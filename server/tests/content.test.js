// Test tích hợp: đánh giá, tin tức, cửa hàng, khuyến mãi, nhân viên. DB riêng (node --test chạy các file song song).
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-content";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";

const { default: app } = await import("../src/app.js");
const { Category } = await import("../src/modules/categories/category.model.js");
const { Product } = await import("../src/modules/products/product.model.js");
const { Staff } = await import("../src/modules/staff/staff.model.js");
const { Customer } = await import("../src/modules/customers/customer.model.js");
const { Store } = await import("../src/modules/stores/store.model.js");
const { Order } = await import("../src/modules/orders/order.model.js");
const { AuditLog } = await import("../src/modules/audit/auditLog.model.js");

let dbOk = true;
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 1500 });
} catch {
  dbOk = false;
}

const P = "/api/v1";
const tok = {};
const as = (who) => {
  const h = (r) => (tok[who] ? r.set("Authorization", `Bearer ${tok[who]}`) : r);
  return {
    get: (p) => h(request(app).get(P + p)),
    post: (p, b) => h(request(app).post(P + p)).send(b),
    patch: (p, b) => h(request(app).patch(P + p)).send(b),
    del: (p) => h(request(app).delete(P + p)),
  };
};

describe("đánh giá / tin tức / cửa hàng / khuyến mãi / nhân viên (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  before(async () => {
    await mongoose.connection.db.dropDatabase();
    await Category.create({ slug: "hg", name: "HG" });
    await Product.create({ sku: "KIT1", slug: "kit-1", name: "Kit 1", brand: "Bandai", category: "hg", price: 100000, cost: 1, stock: 5 });
    for (const [email, role] of [["owner@t.vn", "owner"], ["sales@t.vn", "sales"], ["edit@t.vn", "editor"]]) {
      const s = new Staff({ name: `NV ${role}`, email, role });
      await s.setPassword("admin123");
      await s.save();
      tok[role] = (await request(app).post(`${P}/admin/auth/login`).send({ email, password: "admin123" })).body.data.accessToken;
    }
    const c = new Customer({ name: "Khách A", email: "a@t.vn" });
    await c.setPassword("12345678");
    await c.save();
    tok.cust = (await request(app).post(`${P}/auth/login`).send({ email: "a@t.vn", password: "12345678" })).body.data.accessToken;
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
  });

  test("đánh giá: gửi → chờ duyệt (chỉ người viết thấy) → duyệt → tính điểm; công khai không lộ email", async () => {
    assert.equal((await as("guest").post("/products/kit-1/reviews", { star: 5, text: "Đẹp" })).body.error.details.fields.name, "Vui lòng nhập tên của bạn.");
    const g = await as("guest").post("/products/kit-1/reviews", { star: 4, text: "Ổn", name: "Khách lẻ" });
    assert.equal(g.status, 201);
    const mine = await as("cust").post("/products/kit-1/reviews", { star: 2, text: "Hộp móp" });
    assert.equal(mine.body.data.user, "Khách A");
    assert.equal(mine.body.data.status, "PENDING");

    assert.equal((await as("guest").get("/products/kit-1/reviews")).body.data.length, 0);
    const own = await as("cust").get("/products/kit-1/reviews");
    assert.deepEqual(own.body.data.map((r) => r.status), ["PENDING"]);
    assert.equal("email" in own.body.data[0] || "customerId" in own.body.data[0], false);

    const list = await as("sales").get("/admin/reviews?status=PENDING");
    assert.equal(list.body.data.length, 2);
    assert.equal(list.body.data[0].productName, "Kit 1");
    assert.equal(list.body.data[0].email, "a@t.vn");

    await as("sales").patch(`/admin/reviews/${g.body.data.id}`, { status: "APPROVED", reply: "Cảm ơn bạn" });
    await as("sales").patch(`/admin/reviews/${mine.body.data.id}`, { status: "APPROVED" });
    let p = await Product.findOne({ sku: "KIT1" });
    assert.deepEqual([p.ratingAvg, p.ratingCount], [3, 2]);
    const pub = await as("guest").get("/products/kit-1/reviews");
    assert.deepEqual(pub.body.meta.summary, { avg: 3, count: 2, byStar: { 1: 0, 2: 1, 3: 0, 4: 1, 5: 0 } });
    assert.deepEqual((await AuditLog.find({ target: "Đánh giá" })).map((a) => a.action).sort(), ["Duyệt đánh giá", "Duyệt đánh giá", "Phản hồi đánh giá"]);

    assert.equal((await as("sales").del(`/admin/reviews/${mine.body.data.id}`)).status, 204);
    p = await Product.findOne({ sku: "KIT1" });
    assert.deepEqual([p.ratingAvg, p.ratingCount], [4, 1]);
    assert.equal((await as("editor").get("/admin/reviews")).status, 403);
  });

  test("tin tức: nháp ẩn, lên lịch cần giờ tương lai, đã tới giờ thì hiện; đổi slug trùng → 409", async () => {
    const future = new Date(Date.now() + 3600e3).toISOString();
    assert.equal((await as("editor").post("/admin/posts", { title: "Lịch sai", status: "SCHEDULED" })).status, 400);
    const a = await as("editor").post("/admin/posts", { title: "Bài Đăng Ngay", body: ["Đoạn 1"], status: "PUBLISHED" });
    assert.equal(a.body.data.slug, "bai-dang-ngay");
    assert.equal(a.body.data.author, "NV editor");
    await as("editor").post("/admin/posts", { title: "Bài nháp", status: "DRAFT" });
    await as("editor").post("/admin/posts", { title: "Bài hẹn giờ", status: "SCHEDULED", publishAt: future });

    let pub = await as("guest").get("/posts");
    assert.deepEqual(pub.body.data.map((p) => p.slug), ["bai-dang-ngay"]);
    assert.equal(pub.body.data[0].body, undefined);
    assert.equal((await as("guest").get("/posts/bai-nhap")).status, 404);
    assert.deepEqual((await as("guest").get("/posts/bai-dang-ngay")).body.data.body, ["Đoạn 1"]);

    // Hẹn giờ đã tới (sửa thẳng DB) → tự hiện, không cần cron
    await mongoose.connection.collection("posts").updateOne({ slug: "bai-hen-gio" }, { $set: { publishAt: new Date(Date.now() - 1000) } });
    pub = await as("guest").get("/posts");
    assert.equal(pub.body.meta.total, 2);

    assert.equal((await as("editor").patch("/admin/posts/bai-nhap", { slug: "bai-dang-ngay" })).status, 409);
    assert.equal((await as("editor").patch("/admin/posts/bai-nhap", { slug: "bai-moi", status: "PUBLISHED" })).body.data.slug, "bai-moi");
    assert.equal((await as("editor").del("/admin/posts/bai-moi")).status, 204);
    assert.equal((await as("sales").get("/admin/posts")).status, 403);
  });

  test("cửa hàng: tạo / sửa; còn đơn nhận tại cửa hàng chưa xong → 409 IN_USE", async () => {
    const s = await as("editor").post("/admin/stores", { name: "CN Test", province: "Hà Nội", address: "1 Phố Huế" });
    assert.equal(s.body.data.mapQuery, "1 Phố Huế");
    assert.equal(s.body.data.status, "OPEN");
    const id = s.body.data.id;
    assert.equal((await as("editor").patch(`/admin/stores/${id}`, { status: "CLOSED" })).body.data.status, "CLOSED");
    await Order.create({ code: "WEB1", customer: { name: "a", phone: "0900000000", email: "a@b.vn" }, method: "PICKUP", storeId: id, payment: "COD", items: [{ sku: "KIT1", name: "Kit", price: 1, qty: 1 }], subtotal: 1, total: 1 });
    assert.equal((await as("editor").del(`/admin/stores/${id}`)).body.error.code, "IN_USE");
    await Order.updateOne({ code: "WEB1" }, { $set: { ship: "DELIVERED" } });
    assert.equal((await as("editor").del(`/admin/stores/${id}`)).status, 204);
    assert.equal((await Store.countDocuments()), 0);
  });

  test("khuyến mãi: sales chỉ xem; kiểm tra giá trị theo loại; quá hạn → effectiveStatus EXPIRED; xóa mã đã dùng → tạm dừng", async () => {
    const body = { code: "tet27", type: "PERCENT", value: 10, expiresAt: "2099-12-31" };
    assert.equal((await as("sales").post("/admin/promos", body)).status, 403);
    assert.equal((await as("sales").get("/admin/promos")).status, 200);
    assert.equal((await as("owner").post("/admin/promos", { ...body, value: 150 })).body.error.details.fields.value, "Phần trăm giảm phải từ 1 đến 100.");
    const p = await as("owner").post("/admin/promos", body);
    assert.deepEqual([p.body.data.code, p.body.data.expiresAt, p.body.data.effectiveStatus], ["TET27", "2099-12-31", "ACTIVE"]);
    assert.equal((await as("owner").post("/admin/promos", body)).status, 409);
    // Đổi loại sang FREESHIP mà giữ value 10 → lỗi (kiểm tra trên giá trị đã gộp)
    assert.equal((await as("owner").patch("/admin/promos/TET27", { type: "FREESHIP" })).status, 400);
    assert.equal((await as("owner").patch("/admin/promos/TET27", { type: "FREESHIP", value: 0 })).body.data.type, "FREESHIP");

    await as("owner").post("/admin/promos", { code: "CU", type: "AMOUNT", value: 1000, expiresAt: "2020-01-01" });
    const list = await as("owner").get("/admin/promos?status=EXPIRED");
    assert.deepEqual(list.body.data.map((x) => [x.code, x.status, x.effectiveStatus]), [["CU", "ACTIVE", "EXPIRED"]]);

    await mongoose.connection.collection("promos").updateOne({ code: "TET27" }, { $set: { used: 3 } });
    assert.equal((await as("owner").del("/admin/promos/TET27")).body.data.result, "paused");
    assert.equal((await as("owner").del("/admin/promos/CU")).body.data.result, "deleted");
  });

  test("nhân viên: tạo + đăng nhập; không tự khóa / tự đổi vai trò; giữ ≥ 1 owner; khóa → phiên bị thu hồi", async () => {
    assert.equal((await as("sales").get("/admin/staff")).status, 403);
    const n = await as("owner").post("/admin/staff", { name: "Kho Mới", email: "KHO2@t.vn", role: "warehouse", password: "matkhau123" });
    assert.equal(n.status, 201);
    assert.equal(n.body.data.email, "kho2@t.vn");
    assert.equal(n.body.data.passwordHash, undefined);
    assert.equal((await as("owner").post("/admin/staff", { name: "Trùng", email: "kho2@t.vn", role: "sales", password: "matkhau123" })).status, 409);

    const login = await request(app).post(`${P}/admin/auth/login`).send({ email: "kho2@t.vn", password: "matkhau123" });
    assert.equal(login.status, 200);
    tok.kho2 = login.body.data.accessToken;

    const ownerId = (await Staff.findOne({ email: "owner@t.vn" })).id;
    assert.equal((await as("owner").patch(`/admin/staff/${ownerId}`, { active: false })).body.error.message, "Bạn không thể tự khóa tài khoản của mình.");
    assert.equal((await as("owner").patch(`/admin/staff/${ownerId}`, { role: "manager" })).status, 409);

    // Khóa → request tiếp theo bị chặn ACCOUNT_DISABLED
    const id = n.body.data.id;
    assert.equal((await as("owner").patch(`/admin/staff/${id}`, { active: false })).body.data.active, false);
    assert.equal((await as("kho2").get("/admin/me")).body.error.code, "ACCOUNT_DISABLED");
    await as("owner").patch(`/admin/staff/${id}`, { active: true });
    assert.equal((await as("owner").post(`/admin/staff/${id}/reset-password`, { password: "moi12345" })).status, 204);
    assert.equal((await request(app).post(`${P}/admin/auth/login`).send({ email: "kho2@t.vn", password: "moi12345" })).status, 200);
    assert.ok(await AuditLog.exists({ action: "Đặt lại mật khẩu", target: "Nhân viên" }));
  });
});

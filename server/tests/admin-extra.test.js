// Test tích hợp: khách hàng, dashboard, thông báo, hóa đơn, đăng nhập thay. DB riêng (node --test chạy song song).
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-extra";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

// Upload: luôn lưu ra thư mục tạm (không đụng server/uploads, không gửi lên Cloudinary kể cả khi .env có cấu hình)
const UPLOAD_DIR = path.join(os.tmpdir(), `lbx-upload-test-${process.pid}`);
process.env.UPLOAD_DIR = UPLOAD_DIR;
process.env.CLOUDINARY_CLOUD_NAME = "";

const { default: app } = await import("../src/app.js");
const { Product } = await import("../src/modules/products/product.model.js");
const { Staff } = await import("../src/modules/staff/staff.model.js");
const { Customer } = await import("../src/modules/customers/customer.model.js");
const { Order } = await import("../src/modules/orders/order.model.js");
const { Review } = await import("../src/modules/reviews/review.model.js");
const { AuditLog } = await import("../src/modules/audit/auditLog.model.js");
const { todayVN } = await import("../src/modules/dashboard/dashboard.service.js");

let dbOk = true;
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 1500 });
} catch {
  dbOk = false;
}

const P = "/api/v1/admin";
const tok = {};
const ids = {};
const get = (who, p) => request(app).get(P + p).set("Authorization", `Bearer ${tok[who]}`);
const post = (who, p, b) => request(app).post(P + p).set("Authorization", `Bearer ${tok[who]}`).send(b);
const cookieOf = (res) => res.headers["set-cookie"].find((c) => c.startsWith("lbx_adm_rt=")).split(";")[0];

const order = (code, phone, email, total, ship, extra = {}) => ({
  code, customer: { name: `Khách ${phone}`, phone, email }, method: "SHIP", address: "1 Phố", province: "Hà Nội", payment: "COD",
  ship, items: [{ sku: "KIT1", name: "Kit 1", price: total, qty: 1 }], subtotal: total, total, ...extra,
});

describe("khách hàng / dashboard / thông báo / hóa đơn / đăng nhập thay (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  before(async () => {
    await mongoose.connection.db.dropDatabase();
    await Product.create([
      { sku: "KIT1", slug: "kit-1", name: "Kit 1", brand: "B", category: "hg", price: 1, cost: 1, stock: 1, minStock: 3 },
      { sku: "KIT2", slug: "kit-2", name: "Kit 2", brand: "B", category: "hg", price: 1, cost: 1, stock: 9, minStock: 3 },
      { sku: "KIT3", slug: "kit-3", name: "Kit 3", brand: "B", category: "hg", price: 1, cost: 1, stock: 0, minStock: 3, status: "HIDDEN" },
    ]);
    for (const [email, role, name] of [["owner@t.vn", "owner", "Chủ"], ["sales@t.vn", "sales", "Bán"], ["kho@t.vn", "warehouse", "Kho"], ["edit@t.vn", "editor", "Biên"]]) {
      const s = new Staff({ name, email, role });
      await s.setPassword("admin123");
      await s.save();
      ids[role] = s.id;
      tok[role] = (await request(app).post(`${P}/auth/login`).send({ email, password: "admin123" })).body.data.accessToken;
    }
    const c = new Customer({ name: "Tài khoản A", email: "a@t.vn", phone: "0900000001" });
    await c.setPassword("12345678");
    await c.save();
    const c2 = new Customer({ name: "Chưa mua", email: "b@t.vn" });
    await c2.setPassword("12345678");
    await c2.save();

    const now = new Date();
    await Order.create([
      order("WEB1", "0900000001", "a@t.vn", 4_000_000, "DELIVERED", { createdAt: new Date(now - 3 * 864e5) }),
      order("WEB2", "0900000001", "a@t.vn", 2_000_000, "PENDING", { note: "<script>alert(1)</script>" }),
      order("WEB3", "0900000001", "a@t.vn", 9_000_000, "CANCELLED", { createdAt: new Date(now - 3600e3) }),
      order("WEB4", "0900000002", "khach@t.vn", 500_000, "SHIPPING"),
    ]);
    await Review.create({ sku: "KIT1", user: "Đỗ Nam", star: 5, text: "Tốt", status: "PENDING" });
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
    fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
  });

  test("upload ảnh: kiểm tra nội dung file, lưu local khi dev, ảnh nhúng được từ origin khác", async () => {
    // PNG 1×1 hợp lệ
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4f40000000049454e44ae426082", "hex");
    const up = (who, buf, name, type) => request(app).post(`${P}/uploads`).set("Authorization", `Bearer ${tok[who]}`).attach("file", buf, { filename: name, contentType: type });

    const r = await up("warehouse", png, "kit.png", "image/png");
    assert.equal(r.status, 201);
    assert.match(r.body.data.url, /^http:\/\/localhost:\d+\/uploads\/\d{4}-\d{2}\/[a-f0-9]{24}\.png$/);
    const file = await request(app).get(new URL(r.body.data.url).pathname);
    assert.equal(file.status, 200);
    assert.match(file.headers["content-type"], /image\/png/);
    assert.equal(file.headers["cross-origin-resource-policy"], "cross-origin");

    // File chữ giả làm PNG (đúng đuôi + mimetype) → bị từ chối theo nội dung
    const fake = await up("warehouse", Buffer.from("<svg onload=alert(1)>"), "x.png", "image/png");
    assert.equal(fake.status, 400);
    assert.equal(fake.body.error.details.fields.file, "Nội dung không phải ảnh.");
    assert.equal((await up("warehouse", png, "x.gif", "image/gif")).status, 400); // mimetype không cho phép
    assert.equal((await up("editor", png, "tin.png", "image/png")).status, 201); // biên tập (news) được upload ảnh bài viết
    assert.equal((await up("sales", png, "x.png", "image/png")).status, 403);
    assert.equal((await request(app).get("/uploads/khong-co.png")).status, 404);
  });

  test("khách hàng: gom theo SĐT, bỏ đơn hủy khỏi 'đã chi', gộp tài khoản, hạng", async () => {
    assert.equal((await get("warehouse", "/customers")).status, 403);
    const r = await get("sales", "/customers");
    const a = r.body.data.find((x) => x.key === "0900000001");
    assert.deepEqual([a.name, a.orders, a.spent, a.registered, a.tier], ["Tài khoản A", 3, 6_000_000, true, "VIP"]);
    const g = r.body.data.find((x) => x.key === "0900000002");
    assert.deepEqual([g.registered, g.tier], [false, "Mới"]);
    const none = r.body.data.find((x) => x.key === "b@t.vn");
    assert.deepEqual([none.orders, none.registered], [0, true]);
    assert.deepEqual(r.body.data.map((x) => x.key), ["0900000001", "0900000002", "b@t.vn"]); // mặc định -spent
    assert.deepEqual(r.body.meta.counts, { VIP: 1, "Thân thiết": 0, "Mới": 2 });

    assert.equal((await get("sales", "/customers?q=tai khoan")).body.meta.total, 1); // không dấu
    assert.equal((await get("sales", `/customers?tier=${encodeURIComponent("Mới")}`)).body.meta.total, 2);
    const d = await get("sales", "/customers/0900000001");
    assert.deepEqual(d.body.data.recentOrders.map((o) => o.code), ["WEB2", "WEB3", "WEB1"]);
    assert.equal((await get("sales", "/customers/khong-co")).status, 404);

    // Khách mới đăng ký: có ngày đăng ký, lọc theo có/không tài khoản, sắp mới nhất trước (vãng lai xếp cuối)
    await Customer.collection.updateOne({ email: "b@t.vn" }, { $set: { createdAt: new Date(Date.now() + 60_000) } });
    const reg = await get("sales", "/customers?registered=true&sort=-registeredAt");
    assert.deepEqual(reg.body.data.map((x) => x.key), ["b@t.vn", "0900000001"]);
    assert.ok(reg.body.data.every((x) => x.registeredAt));
    const guests = (await get("sales", "/customers?registered=false")).body.data;
    assert.deepEqual(guests.map((x) => [x.key, x.registeredAt]), [["0900000002", null]]);
    assert.equal((await get("sales", "/customers?sort=-registeredAt")).body.data.at(-1).key, "0900000002");
    assert.equal((await get("sales", "/customers?registered=co")).status, 400);
  });

  test("dashboard: doanh thu hôm nay / 14 ngày bỏ đơn hủy, hàng sắp hết bỏ sản phẩm ẩn", async () => {
    assert.equal((await get("editor", "/dashboard")).status, 403);
    const d = (await get("sales", "/dashboard")).body.data;
    assert.equal(d.date, todayVN());
    assert.deepEqual(d.today, { revenue: 2_500_000, orders: 2 }); // WEB2 + WEB4, WEB3 hủy
    assert.equal(d.revenue14d.length, 14);
    assert.equal(d.revenue14d.at(-1).date, todayVN());
    assert.equal(d.revenue14d.reduce((s, x) => s + x.revenue, 0), 6_500_000);
    assert.deepEqual([d.pending, d.shipping, d.lowStock], [1, 1, 1]);
    assert.deepEqual(d.lowStockItems.map((p) => p.sku), ["KIT1"]);
    assert.equal(d.recentOrders.length, 4);
    assert.deepEqual(d.topProducts[0], { sku: "KIT1", name: "Kit 1", sold: 3, revenue: 6_500_000 });
  });

  test("thông báo: theo quyền của vai trò", async () => {
    const kinds = async (who) => [...new Set((await get(who, "/notifications")).body.data.map((n) => n.kind))].sort();
    assert.deepEqual(await kinds("owner"), ["customer", "order", "review", "stock"]);
    assert.deepEqual(await kinds("sales"), ["customer", "order", "review"]);
    assert.deepEqual(await kinds("warehouse"), ["order", "stock"]);
    assert.deepEqual(await kinds("editor"), []);
    const n = (await get("owner", "/notifications")).body.data;
    assert.ok(n.some((x) => x.msg === "Đơn mới WEB2 · Khách 0900000001" && x.href === "/don-hang/WEB2"));
    assert.ok(n.some((x) => x.msg === "Sắp hết (1): Kit 1"));
    assert.ok(n.some((x) => x.kind === "customer" && x.msg === "Khách mới đăng ký: Tài khoản A" && x.href === "/khach-hang?tab=new"));
    // Tài khoản cũ hơn 7 ngày không còn trong chuông
    await Customer.collection.updateMany({}, { $set: { createdAt: new Date(Date.now() - 8 * 86_400_000) } });
    assert.ok(!(await get("owner", "/notifications")).body.data.some((x) => x.kind === "customer"));
  });

  test("hóa đơn: HTML, escape dữ liệu khách nhập", async () => {
    const r = await get("sales", "/orders/WEB2/invoice");
    assert.equal(r.status, 200);
    assert.match(r.headers["content-type"], /text\/html/);
    assert.ok(r.text.includes("Hóa đơn WEB2"));
    assert.ok(r.text.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(!r.text.includes("<script>alert"));
    assert.equal((await get("editor", "/orders/WEB2/invoice")).status, 403);
  });

  test("đăng nhập thay: chỉ owner; nhật ký ghi 'NV (qua Chủ)'; giữ qua refresh; thoát về owner", async () => {
    assert.equal((await post("sales", "/auth/impersonate", { staffId: ids.warehouse })).status, 403);
    assert.equal((await post("owner", "/auth/impersonate", { staffId: ids.owner })).status, 409);

    const login = await request(app).post(`${P}/auth/login`).send({ email: "owner@t.vn", password: "admin123" });
    const r = await request(app).post(`${P}/auth/impersonate`).set("Authorization", `Bearer ${login.body.data.accessToken}`).set("Cookie", cookieOf(login)).send({ staffId: ids.sales });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.data.user.role, r.body.data.user.impersonatedBy.name], ["sales", "Chủ"]);
    tok.imp = r.body.data.accessToken;

    // Thao tác với quyền của sales, nhật ký ghi người thực sự thao tác
    assert.equal((await get("imp", "/staff")).status, 403);
    assert.equal((await post("imp", "/orders/WEB2/notes", { note: "Gọi khách" })).status, 200);
    assert.equal((await AuditLog.findOne({ action: "Ghi chú đơn" })).by, "Bán (qua Chủ)");
    assert.equal((await request(app).patch(`${P}/me/password`).set("Authorization", `Bearer ${tok.imp}`).send({ currentPassword: "admin123", newPassword: "xxxxxxxx" })).status, 403);

    // Tải lại trang: refresh vẫn giữ đăng nhập thay
    const ref = await request(app).post(`${P}/auth/refresh`).set("Cookie", cookieOf(r));
    assert.equal(ref.body.data.user.impersonatedBy.name, "Chủ");

    // Thoát → về owner, không còn impersonatedBy
    const back = await request(app).post(`${P}/auth/unimpersonate`).set("Authorization", `Bearer ${ref.body.data.accessToken}`).set("Cookie", cookieOf(ref));
    assert.deepEqual([back.body.data.user.role, back.body.data.user.impersonatedBy], ["owner", undefined]);
    assert.ok(await AuditLog.exists({ action: "Đăng nhập thay", by: "Chủ" }));
    assert.ok(await AuditLog.exists({ action: "Thoát đăng nhập thay", by: "Chủ" }));
    assert.equal((await post("sales", "/auth/unimpersonate", {})).status, 400);

    // Owner bị khóa giữa chừng → phiên đăng nhập thay vô hiệu
    const r2 = await request(app).post(`${P}/auth/impersonate`).set("Authorization", `Bearer ${back.body.data.accessToken}`).set("Cookie", cookieOf(back)).send({ staffId: ids.editor });
    await Staff.updateOne({ _id: ids.owner }, { $set: { active: false } });
    assert.equal((await request(app).get(`${P}/me`).set("Authorization", `Bearer ${r2.body.data.accessToken}`)).status, 401);
    await Staff.updateOne({ _id: ids.owner }, { $set: { active: true } });
  });
});

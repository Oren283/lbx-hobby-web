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
    for (const [email, role] of [["owner@t.vn", "owner"], ["sales@t.vn", "sales"], ["edit@t.vn", "editor"], ["mgr@t.vn", "manager"]]) {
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

  test("sản phẩm: không nhập mã → tự tạo SP0001…, bỏ qua mã đã có", async () => {
    await Product.create({ sku: "SP0001", slug: "sp-co-san", name: "Có sẵn", brand: "B", category: "hg", price: 1, cost: 1 });
    const body = { name: "Mã tự tạo", brand: "B", category: "hg", price: 1000, cost: 1, status: "ACTIVE" };
    const r = await as("owner").post("/admin/products", body);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual([r.body.data.sku, r.body.data.slug], ["SP0002", "ma-tu-tao-sp0002"]);
    await Product.deleteMany({ sku: { $in: ["SP0001", "SP0002"] } });
  });

  test("sản phẩm không có danh mục: tạo được, vẫn bán trên storefront (tất cả / tìm kiếm), không nằm trong danh mục nào", async () => {
    const body = { sku: "NOCAT1", name: "Chưa phân loại", brand: "B", price: 1000, cost: 1, status: "ACTIVE" };
    const r = await as("owner").post("/admin/products", body);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.category, "");
    assert.equal((await as("owner").post("/admin/products", { ...body, sku: "NOCAT2", category: "khong-co" })).status, 400); // danh mục lạ vẫn bị chặn
    assert.ok((await as("guest").get("/products?category=tat-ca&limit=50")).body.data.some((p) => p.sku === "NOCAT1"));
    assert.ok((await as("guest").get("/products?q=phân loại")).body.data.some((p) => p.sku === "NOCAT1"));
    assert.ok(!(await as("guest").get("/products?category=hg")).body.data.some((p) => p.sku === "NOCAT1"));
    const d = (await as("guest").get(`/products/${r.body.data.slug}`)).body.data;
    assert.deepEqual(d.categoryPath, []);
    assert.deepEqual((await as("guest").get(`/products/${r.body.data.slug}/related`)).body.data, []);
    // Bỏ danh mục của sản phẩm đang có danh mục
    assert.equal((await as("owner").patch("/admin/products/KIT1", { category: "" })).body.data.category, "");
    await as("owner").patch("/admin/products/KIT1", { category: "hg" });
    await Product.deleteMany({ sku: "NOCAT1" });
  });

  test("danh mục con của danh mục bị ẩn không trả về cho storefront", async () => {
    const parent = await Category.create({ slug: "an", name: "Ẩn", visible: false });
    await Category.create({ slug: "con", name: "Con", parent: parent._id });
    const slugs = (await as("guest").get("/categories")).body.data.map((c) => c.slug);
    assert.deepEqual(slugs, ["hg"]);
  });

  test("danh mục: showOnHome độc lập với showInMenu, mặc định gốc bật / con tắt", async () => {
    const root = await as("owner").post("/admin/categories", { name: "Gốc Home" });
    const kid = await as("owner").post("/admin/categories", { name: "Con Home", parent: root.body.data.id, showInMenu: false });
    assert.deepEqual([root.body.data.showOnHome, kid.body.data.showOnHome], [true, false]);
    assert.equal((await as("owner").patch(`/admin/categories/${kid.body.data.id}`, { showOnHome: true })).body.data.showOnHome, true);
    const pub = (await as("guest").get("/categories")).body.data.find((c) => c.slug === "con-home");
    assert.deepEqual([pub.showInMenu, pub.showOnHome], [false, true]);
    // Bản ghi cũ chưa có cờ: gốc đang hiện menu → true
    assert.equal((await as("guest").get("/categories")).body.data.find((c) => c.slug === "hg").showOnHome, true);
    await Category.deleteMany({ slug: { $in: ["goc-home", "con-home"] } });
  });

  test("hàng order lọc thêm được theo danh mục (preorder=true&category=…)", async () => {
    await Category.create({ slug: "mg", name: "MG" });
    await Product.create({ sku: "PO1", slug: "po1", name: "PO 1", brand: "B", category: "hg", price: 1, cost: 1, isPreorder: true });
    await Product.create({ sku: "PO2", slug: "po2", name: "PO 2", brand: "B", category: "mg", price: 1, cost: 1, isPreorder: true });
    const skus = async (qs) => (await as("guest").get(`/products?${qs}`)).body.data.map((p) => p.sku).sort();
    assert.deepEqual(await skus("category=hang-order"), ["PO1", "PO2"]);
    assert.deepEqual(await skus("preorder=true&category=hg"), ["PO1"]);
    assert.deepEqual(await skus("preorder=true&category=mg"), ["PO2"]);
    await Product.deleteMany({ sku: { $in: ["PO1", "PO2"] } });
    await Category.deleteOne({ slug: "mg" });
  });

  test("tìm sản phẩm: viết liền hay viết rời đều ra", async () => {
    await Product.create({ sku: "MNP-XH03", slug: "aobing", name: "MNP-XH03 AoBing Model Kit", brand: "Motor Nuclear", category: "hg", price: 1, cost: 1, stock: 1 });
    const found = async (q) => (await as("guest").get(`/products?q=${encodeURIComponent(q)}`)).body.data.map((p) => p.sku);
    for (const q of ["aobing", "ao bing", "Ao-Bing", "mnpxh03", "motornuclear"]) assert.deepEqual(await found(q), ["MNP-XH03"], q);
    assert.deepEqual(await found("obing model x"), []);
    await Product.deleteOne({ sku: "MNP-XH03" });
  });

  test("flash sale: giá sale áp dụng tới hết giờ rồi tự về giá thường", async () => {
    await Product.create({ sku: "FS1", slug: "fs1", name: "Flash", brand: "B", category: "hg", price: 200000, cost: 1, stock: 5 });
    const get = async () => (await as("guest").get("/products/fs1")).body.data;
    const set = (patch) => as("owner").patch("/admin/products/FS1", patch);
    const later = new Date(Date.now() + 3600_000).toISOString();

    assert.equal((await set({ flashSale: true, flashPrice: 250000, flashEndsAt: later })).status, 400);
    assert.equal((await set({ flashSale: true, flashPrice: 150000, flashEndsAt: "2020-01-01T00:00:00Z" })).status, 400);
    assert.equal((await set({ flashSale: true, flashPrice: 150000, flashEndsAt: later })).status, 200);
    let p = await get();
    assert.deepEqual([p.price, p.oldPrice, p.flash.price, p.flashPrice], [150000, 200000, 200000, undefined]);
    const quote = () => as("guest").post("/checkout/quote", { items: [{ sku: "FS1", qty: 2 }], method: "PICKUP" });
    assert.equal((await quote()).body.data.subtotal, 300000);

    await Product.updateOne({ sku: "FS1" }, { $set: { flashEndsAt: new Date(Date.now() - 1000) } });
    p = await get();
    assert.deepEqual([p.price, p.oldPrice, p.flash], [200000, undefined, undefined]);
    assert.equal((await quote()).body.data.subtotal, 400000);
    // Đợt đã hết vẫn sửa được thông tin khác
    assert.equal((await set({ name: "Flash 2", flashSale: true })).status, 200);
    await Product.deleteOne({ sku: "FS1" });
  });

  test("tin tức: tiêu đề dài không tạo đường dẫn dư dấu gạch cuối", async () => {
    const title = "Mobile Suit Gundam G Frame FA 09 ra mat vao ngay 16 thang 3 xuat hien";
    const r = await as("editor").post("/admin/posts", { title, excerpt: "", status: "DRAFT" });
    assert.equal(r.status, 201);
    assert.doesNotMatch(r.body.data.slug, /-$/);
    assert.equal((await as("editor").patch(`/admin/posts/${r.body.data.slug}`, { slug: r.body.data.slug })).status, 200);
    await as("editor").del(`/admin/posts/${r.body.data.slug}`);
  });

  test("mã giảm giá công khai: chỉ mã dùng được và được phép hiện, không lộ số lượt", async () => {
    const make = (code, extra) => as("owner").post("/admin/promos", { code, type: "AMOUNT", value: 1000, expiresAt: "2099-01-01", ...extra });
    for (const [code, extra] of [["HIEN", { limit: 5 }], ["RIENG", { showOnSite: false }], ["CUHET", { expiresAt: "2020-01-01" }], ["DUNG", { status: "PAUSED" }]]) assert.equal((await make(code, extra)).status, 201);
    const data = (await as("guest").get("/promos")).body.data;
    assert.deepEqual(data.map((x) => x.code), ["HIEN"]);
    assert.deepEqual([data[0].limited, data[0].used, data[0].limit], [true, undefined, undefined]);
    for (const code of ["HIEN", "RIENG", "CUHET", "DUNG"]) await as("owner").del(`/admin/promos/${code}`);
  });

  test("đánh giá: chỉ khách đã mua + nhận hàng, 1 lần / sản phẩm → hiện ngay, tính điểm → phản hồi / ẩn / hiện lại; công khai không lộ email", async () => {
    // §8.25: khách vãng lai → 401; có tài khoản nhưng chưa nhận hàng → 403
    assert.equal((await as("guest").post("/products/kit-1/reviews", { star: 5, text: "Đẹp", name: "Lẻ" })).status, 401);
    assert.deepEqual((await as("guest").get("/products/kit-1/reviews/eligibility")).body.data, { canReview: false, reason: "LOGIN" });
    assert.equal((await as("cust").post("/products/kit-1/reviews", { star: 2, text: "Hộp móp" })).body.error.code, "REVIEW_NOT_ALLOWED");
    const order = (code, customer, ship) => ({
      code, customer, method: "SHIP", address: "x", province: "Hà Nội", payment: "COD", paid: "PAID", ship,
      items: [{ sku: "KIT1", name: "Kit 1", price: 100000, qty: 1 }], subtotal: 100000, total: 100000,
    });
    const a = await Customer.findOne({ email: "a@t.vn" });
    await Order.create(order("WEB900001", { name: "Khách A", phone: "0901111111", email: "a@t.vn", customerId: a._id }, "SHIPPING"));
    assert.equal((await as("cust").post("/products/kit-1/reviews", { star: 2, text: "Hộp móp" })).status, 403); // chưa giao xong
    await Order.updateOne({ code: "WEB900001" }, { ship: "DELIVERED" });
    assert.deepEqual((await as("cust").get("/products/kit-1/reviews/eligibility")).body.data, { canReview: true, reason: null });

    // Khách B đặt hàng không đăng nhập, đăng ký sau bằng cùng email: đơn vẫn tính (§6.6)
    await Order.create(order("WEB900002", { name: "Khách lẻ", phone: "0902222222", email: "b@t.vn" }, "DELIVERED"));
    const b = new Customer({ name: "Khách lẻ", email: "b@t.vn" });
    await b.setPassword("12345678");
    await b.save();
    tok.custB = (await request(app).post(`${P}/auth/login`).send({ email: "b@t.vn", password: "12345678" })).body.data.accessToken;
    const g = await as("custB").post("/products/kit-1/reviews", { star: 4, text: "Ổn" });
    assert.equal(g.status, 201);
    assert.equal(g.body.data.verified, true);
    const mine = await as("cust").post("/products/kit-1/reviews", { star: 2, text: "Hộp móp" });
    assert.equal(mine.body.data.user, "Khách A");
    assert.equal(mine.body.data.status, "APPROVED");
    assert.equal((await as("cust").post("/products/kit-1/reviews", { star: 5, text: "Lần 2" })).status, 409);
    assert.equal((await as("cust").get("/products/kit-1/reviews/eligibility")).body.data.reason, "ALREADY_REVIEWED");

    assert.equal((await as("guest").get("/products/kit-1/reviews")).body.data.length, 2);

    const list = await as("sales").get("/admin/reviews?status=APPROVED");
    assert.equal(list.body.data.length, 2);
    assert.equal(list.body.data[0].productName, "Kit 1");
    assert.equal(list.body.data[0].email, "a@t.vn");

    await as("sales").patch(`/admin/reviews/${g.body.data.id}`, { status: "APPROVED", reply: "Cảm ơn bạn" });
    await as("sales").patch(`/admin/reviews/${mine.body.data.id}`, { status: "HIDDEN" });
    assert.equal((await as("guest").get("/products/kit-1/reviews")).body.data.length, 1);
    await as("sales").patch(`/admin/reviews/${mine.body.data.id}`, { status: "APPROVED" });
    let p = await Product.findOne({ sku: "KIT1" });
    assert.deepEqual([p.ratingAvg, p.ratingCount], [3, 2]);
    const pub = await as("guest").get("/products/kit-1/reviews");
    assert.deepEqual(pub.body.meta.summary, { avg: 3, count: 2, byStar: { 1: 0, 2: 1, 3: 0, 4: 1, 5: 0 } });
    assert.deepEqual((await AuditLog.find({ target: "Đánh giá" })).map((a) => a.action).sort(), ["Hiện đánh giá", "Phản hồi đánh giá", "Ẩn đánh giá"]);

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
    // Quản lý: xem được, không thêm / đặt lại mật khẩu / khóa Chủ shop
    assert.equal((await as("manager").get("/admin/staff")).status, 200);
    assert.equal((await as("manager").post("/admin/staff", { name: "X", email: "x@t.vn", role: "sales", password: "matkhau123" })).status, 403);
    const boss = (await as("owner").get("/admin/staff")).body.data.find((s) => s.role === "owner").id;
    assert.equal((await as("manager").patch(`/admin/staff/${boss}`, { active: false })).status, 403);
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
    assert.equal((await as("manager").patch(`/admin/staff/${id}`, { active: false, role: "owner" })).status, 403);
    assert.equal((await as("manager").post(`/admin/staff/${id}/reset-password`, { password: "moi12345" })).status, 403);
    assert.equal((await as("manager").patch(`/admin/staff/${id}`, { active: false })).body.data.active, false);
    await as("manager").patch(`/admin/staff/${id}`, { active: true });
    assert.equal((await as("owner").patch(`/admin/staff/${id}`, { active: false })).body.data.active, false);
    assert.equal((await as("kho2").get("/admin/me")).body.error.code, "ACCOUNT_DISABLED");
    await as("owner").patch(`/admin/staff/${id}`, { active: true });
    assert.equal((await as("owner").post(`/admin/staff/${id}/reset-password`, { password: "moi12345" })).status, 204);
    assert.equal((await request(app).post(`${P}/admin/auth/login`).send({ email: "kho2@t.vn", password: "moi12345" })).status, 200);
    assert.ok(await AuditLog.exists({ action: "Đặt lại mật khẩu", target: "Nhân viên" }));
  });
});

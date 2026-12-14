// Test tích hợp kho + nhà cung cấp trên DB riêng (node --test chạy các file song song).
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-inventory";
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
const { AuditLog } = await import("../src/modules/audit/auditLog.model.js");

let dbOk = true;
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 1500 });
} catch {
  dbOk = false;
}

const P = "/api/v1/admin";
const tok = {};
const as = (who) => ({
  get: (path) => request(app).get(P + path).set("Authorization", `Bearer ${tok[who]}`),
  post: (path, body) => request(app).post(P + path).set("Authorization", `Bearer ${tok[who]}`).send(body),
  patch: (path, body) => request(app).patch(P + path).set("Authorization", `Bearer ${tok[who]}`).send(body),
  del: (path) => request(app).delete(P + path).set("Authorization", `Bearer ${tok[who]}`),
});

describe("kho + nhà cung cấp (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  let ncc1;

  before(async () => {
    await mongoose.connection.db.dropDatabase();
    await Category.create({ slug: "hg", name: "HG" });
    await Product.create({ sku: "KIT1", slug: "kit-1", name: "Mô hình Kit 1", brand: "Bandai", category: "hg", price: 500000, cost: 300000, stock: 5 });
    for (const [email, role] of [["kho@t.vn", "warehouse"], ["sales@t.vn", "sales"]]) {
      const s = new Staff({ name: `NV ${role}`, email, role });
      await s.setPassword("admin123");
      await s.save();
    }
    for (const [who, email] of [["kho", "kho@t.vn"], ["sales", "sales@t.vn"]]) {
      tok[who] = (await request(app).post(`${P}/auth/login`).send({ email, password: "admin123" })).body.data.accessToken;
    }
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
  });

  test("sales không vào được kho / nhà cung cấp", async () => {
    assert.equal((await as("sales").get("/inventory")).status, 403);
    assert.equal((await as("sales").get("/suppliers")).status, 403);
  });

  test("nhà cung cấp: tự sinh mã, trùng mã → 409, email sai → 400", async () => {
    const a = await as("kho").post("/suppliers", { name: "Bandai VN", phone: "+84 28 1234" });
    assert.equal(a.status, 201);
    assert.equal(a.body.data.code, "NCC001");
    ncc1 = a.body.data.id;
    assert.equal((await as("kho").post("/suppliers", { name: "B" })).body.data.code, "NCC002");
    assert.equal((await as("kho").post("/suppliers", { code: "ncc001", name: "Trùng" })).status, 409);
    assert.equal((await as("kho").post("/suppliers", { name: "X", email: "sai" })).body.error.details.fields.email, "Email không hợp lệ.");
  });

  test("hồi quy isNew: timestamps đúng với cả isNew true/false; API vẫn trả isNew; migration sửa dữ liệu cũ", async () => {
    const base = { brand: "Bandai", category: "hg", price: 100000, cost: 1, status: "ACTIVE" };
    for (const [sku, isNew] of [["NEWA", true], ["NEWB", false]]) {
      const r = await as("kho").post("/products", { ...base, sku, name: sku, isNew });
      assert.equal(r.body.data.isNew, isNew);
      assert.equal(r.body.data.newArrival, undefined);
      assert.ok(r.body.data.createdAt, `${sku} phải có createdAt`);
      await new Promise((res) => setTimeout(res, 20));
      const u = await as("kho").patch(`/products/${sku}`, { name: `${sku} sửa`, isNew: !isNew });
      assert.equal(u.body.data.isNew, !isNew);
      assert.ok(u.body.data.updatedAt > u.body.data.createdAt, `${sku} phải cập nhật updatedAt`);
    }
    const pub = await request(app).get("/api/v1/products?category=hang-moi-ve");
    // "Hàng mới về" không phụ thuộc cờ isNew: sản phẩm đăng sau đứng trước
    const skus = pub.body.data.map((p) => p.sku).filter((s) => s.startsWith("NEW"));
    assert.deepEqual(skus, ["NEWB", "NEWA"]);

    // Dữ liệu tạo trước khi sửa lỗi: còn trường isNew, thiếu createdAt
    const col = mongoose.connection.collection("products");
    await col.insertOne({ sku: "OLDX", slug: "oldx", name: "Old", brand: "B", category: "hg", price: 1, status: "ACTIVE", isNew: true, updatedAt: new Date() });
    const { runMigrations } = await import("../src/config/migrations.js");
    await runMigrations();
    await runMigrations(); // chạy lại không đổi gì
    const old = await col.findOne({ sku: "OLDX" });
    assert.deepEqual([old.isNew, old.newArrival, old.createdAt instanceof Date], [undefined, true, true]);
    await col.deleteOne({ sku: "OLDX" });
  });

  test("ảnh danh mục: lưu, hiện ở API công khai, xóa bằng chuỗi rỗng, chặn URL sai", async () => {
    const cat = (await as("kho").get("/categories")).body.data.find((c) => c.slug === "hg");
    const url = "https://res.cloudinary.com/demo/image/upload/hg.webp";
    assert.equal((await as("kho").patch(`/categories/${cat.id}`, { image: url })).body.data.image, url);
    const pub = (await request(app).get("/api/v1/categories")).body.data.find((c) => c.slug === "hg");
    assert.equal(pub.image, url);
    assert.equal((await as("kho").patch(`/categories/${cat.id}`, { image: "khong-phai-url" })).status, 400);
    assert.equal((await as("kho").patch(`/categories/${cat.id}`, { image: "" })).body.data.image, "");
    assert.equal((await request(app).get("/api/v1/categories")).body.data.find((c) => c.slug === "hg").image, undefined);
  });

  test("danh mục nhiều cấp: lọc gồm mọi cấp con, breadcrumb đủ cấp, chặn vòng lặp và quá 5 cấp", async () => {
    const hg = (await as("kho").get("/categories")).body.data.find((c) => c.slug === "hg");
    const mk = async (name, parent) => (await as("kho").post("/categories", { name, parent })).body.data;
    const top = await mk("Mô hình", null);
    assert.equal((await as("kho").patch(`/categories/${hg.id}`, { parent: top.id })).status, 200); // gốc cũ → cấp 2
    const l3 = await mk("HG Ver Ka", hg.id);
    const l4 = await mk("HG Ver Ka đặc biệt", l3.id);
    await Product.create({ sku: "DEEP1", slug: "deep-1", name: "Deep", brand: "B", category: l4.slug, price: 1000, cost: 1, status: "ACTIVE" });

    // Lọc theo gốc lấy cả sản phẩm ở cấp 4; breadcrumb đủ 4 cấp
    assert.ok((await request(app).get(`/api/v1/products?category=${top.slug}`)).body.data.some((p) => p.sku === "DEEP1"));
    const detail = (await request(app).get("/api/v1/products/deep-1")).body.data;
    assert.deepEqual(detail.categoryPath.map((c) => c.slug), [top.slug, "hg", l3.slug, l4.slug]);

    // Ẩn cấp 2 → sản phẩm cấp 4 cũng ẩn khỏi storefront
    await as("kho").patch(`/categories/${hg.id}`, { visible: false });
    assert.ok(!(await request(app).get("/api/v1/products?category=tat-ca")).body.data.some((p) => p.sku === "DEEP1"));
    await as("kho").patch(`/categories/${hg.id}`, { visible: true });

    // Vòng lặp: gắn gốc vào con cháu của nó
    const loop = await as("kho").patch(`/categories/${top.id}`, { parent: l4.id });
    assert.equal(loop.body.error.details.fields.parent, "Không thể chọn danh mục con cháu của chính nó làm danh mục cha.");
    // Cấp 5 được, cấp 6 thì không
    const l5 = await mk("Cấp 5", l4.id);
    assert.ok(l5.id);
    assert.equal((await as("kho").post("/categories", { name: "Cấp 6", parent: l5.id })).body.error.details.fields.parent, "Danh mục tối đa 5 cấp.");
    // Chuyển cả nhánh (hg có 4 cấp bên dưới tính cả nó) vào dưới 1 danh mục cấp 2 → 6 cấp → chặn
    const other = await mk("Khác", top.id);
    assert.equal((await as("kho").patch(`/categories/${hg.id}`, { parent: other.id })).status, 400);

    // Dọn: trả hg về gốc như ban đầu
    await Product.deleteOne({ sku: "DEEP1" });
    for (const c of [l5, l4, l3]) await as("kho").del(`/categories/${c.id}`);
    await as("kho").patch(`/categories/${hg.id}`, { parent: null });
    for (const c of [other, top]) await as("kho").del(`/categories/${c.id}`);
    assert.equal((await as("kho").get("/categories")).body.data.length, 1);
  });

  test("tạo sản phẩm có tồn đầu kỳ → ghi phiếu KK", async () => {
    // Kho có quyền products
    const r = await as("kho").post("/products", { sku: "KIT2", name: "Kit 2", brand: "Bandai", category: "hg", price: 100000, cost: 60000, status: "ACTIVE", stock: 4 });
    assert.equal(r.status, 201);
    const moves = await as("kho").get("/stock-moves?sku=KIT2");
    assert.equal(moves.body.data.length, 1);
    assert.deepEqual([moves.body.data[0].slip, moves.body.data[0].qty, moves.body.data[0].note], ["KK0001", 4, "Tồn đầu kỳ"]);
  });

  test("nhập mua: cộng tồn, cập nhật giá vốn, ghi phiếu PN + audit", async () => {
    // Dòng trùng sku / sku không tồn tại
    const dup = await as("kho").post("/stock/imports", { supplierId: ncc1, lines: [{ sku: "KIT1", qty: 1, unitCost: 1 }, { sku: "kit1", qty: 1, unitCost: 1 }] });
    assert.equal(dup.body.error.details.fields["lines[1].sku"], "Sản phẩm bị trùng trong phiếu.");
    const missing = await as("kho").post("/stock/imports", { supplierId: ncc1, lines: [{ sku: "KHONGCO", qty: 1, unitCost: 1 }] });
    assert.equal(missing.body.error.details.fields["lines[0].sku"], "Sản phẩm không tồn tại.");

    const r = await as("kho").post("/stock/imports", { supplierId: ncc1, lines: [{ sku: "KIT1", qty: 10, unitCost: 280000 }, { sku: "KIT2", qty: 2, unitCost: 55000 }] });
    assert.equal(r.status, 201);
    assert.equal(r.body.data.slip, "PN0001");
    assert.equal(r.body.data.moves.length, 2);
    assert.equal(r.body.data.moves[0].note, "NCC001");

    const p = await Product.findOne({ sku: "KIT1" });
    assert.deepEqual([p.stock, p.cost], [15, 280000]);
    const log = await AuditLog.findOne({ action: "Nhập kho" });
    assert.equal(log.detail, "PN0001 · Bandai VN · 2 dòng");
    assert.equal(log.by, "NV warehouse");
  });

  test("kiểm kho: lệch → đặt tồn + phiếu KK; không lệch → slip null", async () => {
    const same = await as("kho").post("/stock/adjustments", { sku: "KIT1", actual: 15 });
    assert.equal(same.status, 200);
    assert.equal(same.body.data.slip, null);

    const r = await as("kho").post("/stock/adjustments", { sku: "kit1", actual: 13, note: "Vỡ hộp" });
    assert.equal(r.status, 201);
    assert.equal(r.body.data.slip, "KK0002");
    assert.equal(r.body.data.move.qty, -2);
    assert.equal(r.body.data.move.unitCost, 280000);
    assert.equal((await Product.findOne({ sku: "KIT1" })).stock, 13);
    assert.equal((await AuditLog.findOne({ action: "Kiểm kho" })).detail, "KK0002 · KIT1: 15 → 13");
  });

  test("tồn kho: held/available/value + totalValue; thẻ kho lọc theo q/dir", async () => {
    const inv = await as("kho").get("/inventory?q=kit");
    const kit1 = inv.body.data.find((x) => x.sku === "KIT1");
    assert.deepEqual([kit1.stock, kit1.held, kit1.available, kit1.value], [13, 0, 13, 13 * 280000]);
    assert.equal(inv.body.meta.totalValue, 13 * 280000 + 6 * 55000);

    const pn = await as("kho").get("/stock-moves?q=PN0001");
    assert.equal(pn.body.meta.total, 2);
    const adj = await as("kho").get("/stock-moves?dir=ADJ");
    assert.equal(adj.body.meta.total, 2);
    assert.equal((await as("kho").get("/stock-moves?dir=XYZ")).status, 400);
  });

  test("nhà cung cấp: importCount; xóa khi có phiếu nhập → ngừng hợp tác; ngừng rồi thì không nhập được", async () => {
    const list = await as("kho").get("/suppliers");
    assert.equal(list.body.data.find((s) => s.code === "NCC001").importCount, 1);

    const del = await as("kho").del(`/suppliers/${ncc1}`);
    assert.equal(del.body.data.result, "deactivated");
    const blocked = await as("kho").post("/stock/imports", { supplierId: ncc1, lines: [{ sku: "KIT1", qty: 1, unitCost: 1 }] });
    assert.ok(blocked.body.error.details.fields.supplierId);

    const ncc2 = list.body.data.find((s) => s.code === "NCC002").id;
    assert.equal((await as("kho").del(`/suppliers/${ncc2}`)).body.data.result, "deleted");
    assert.equal((await AuditLog.findOne({ action: "Ngừng hợp tác" })).detail, "Bandai VN (đã có phiếu nhập)");
  });
});

// Test tồn kho theo chi nhánh (API.md §7.20, §8.21) trên DB riêng.
process.env.NODE_ENV = "test";
process.env.SMTP_HOST = ""; // không gửi email thật khi test
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-branches";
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
const { Store } = await import("../src/modules/stores/store.model.js");
const { Supplier } = await import("../src/modules/suppliers/supplier.model.js");
const { BranchStock } = await import("../src/modules/branches/branchStock.model.js");
const { StockMove } = await import("../src/modules/inventory/stockMove.model.js");
const { AuditLog } = await import("../src/modules/audit/auditLog.model.js");
const { migrateBranchStock } = await import("../src/config/migrations.modules.js");

let dbOk = true;
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 1500 });
} catch {
  dbOk = false;
}

const P = "/api/v1";
const tok = {};
const as = (who) => ({
  get: (path) => request(app).get(P + "/admin" + path).set("Authorization", `Bearer ${tok[who]}`),
  post: (path, body) => request(app).post(P + "/admin" + path).set("Authorization", `Bearer ${tok[who]}`).send(body),
  del: (path) => request(app).delete(P + "/admin" + path).set("Authorization", `Bearer ${tok[who]}`),
});
const qtyAt = async (sku, store) => (await BranchStock.findOne({ sku, storeId: store }))?.qty ?? 0;
const total = async (sku) => (await Product.findOne({ sku })).stock;

describe("tồn kho theo chi nhánh (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  let cn1, cn2, cn3, ncc;

  before(async () => {
    await mongoose.connection.db.dropDatabase();
    await Category.create({ slug: "mgex", name: "MGEX" });
    // Dữ liệu cũ: tồn chung, chưa có chi nhánh
    await Product.create([
      { sku: "MGEX1", slug: "mgex-1", name: "MGEX Strike Freedom", brand: "Bandai", category: "mgex", price: 5000000, cost: 3500000, stock: 8 },
      { sku: "KIT2", slug: "kit-2", name: "Kit 2", brand: "Bandai", category: "mgex", price: 100000, cost: 60000, stock: 3 },
    ]);
    await StockMove.create({ slip: "KK0001", dir: "ADJ", type: "STOCKTAKE", sku: "MGEX1", qty: 8, unitCost: 3500000, note: "Tồn đầu kỳ", by: "x" });
    cn1 = (await Store.create({ name: "CN Đống Đa", province: "Hà Nội", address: "a" }))._id;
    await new Promise((r) => setTimeout(r, 5));
    cn2 = (await Store.create({ name: "CN Phú Nhuận", province: "HCM", address: "b" }))._id;
    await new Promise((r) => setTimeout(r, 5));
    cn3 = (await Store.create({ name: "CN Quận 7", province: "HCM", address: "c" }))._id;
    ncc = (await Supplier.create({ code: "NCC001", name: "Bandai VN" }))._id;
    for (const [email, role] of [["owner@t.vn", "owner"], ["kho@t.vn", "warehouse"], ["sales@t.vn", "sales"], ["bt@t.vn", "editor"]]) {
      const s = new Staff({ name: `NV ${role}`, email, role });
      await s.setPassword("admin123");
      await s.save();
      tok[role] = (await request(app).post(`${P}/admin/auth/login`).send({ email, password: "admin123" })).body.data.accessToken;
    }
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
  });

  test("quyền: sales / editor không vào được; kho lấy được danh sách chi nhánh dù không có quyền cửa hàng", async () => {
    assert.equal((await as("sales").get("/stock/branches")).status, 403);
    assert.equal((await as("editor").get("/stock/transfers")).status, 403);
    assert.equal((await as("warehouse").get("/stores")).status, 403);
    const b = (await as("warehouse").get("/branches")).body.data;
    assert.deepEqual(b.map((x) => [x.name, x.isDefault]), [["CN Đống Đa", true], ["CN Phú Nhuận", false], ["CN Quận 7", false]]);
  });

  test("migration: tồn chung dồn vào chi nhánh mặc định, phiếu cũ gắn chi nhánh; chạy lại không đổi", async () => {
    // Trước migration bảng vẫn hiện tồn cũ ở chi nhánh mặc định (chưa ghi)
    const pre = (await as("owner").get("/stock/branches?q=strike")).body;
    assert.equal(pre.data[0].byBranch[String(cn1)], 8);
    assert.equal(await BranchStock.countDocuments(), 0);

    const r = await migrateBranchStock();
    assert.deepEqual(r, { split: 2, moves: 1 });
    assert.deepEqual(await migrateBranchStock(), { split: 0, moves: 0 });
    assert.equal(await qtyAt("MGEX1", cn1), 8);
    assert.equal(String((await StockMove.findOne({ slip: "KK0001" })).storeId), String(cn1));
  });

  test("nhập hàng theo chi nhánh + bảng tồn có cột tổng (VD: CN1 5, CN2 3 → tổng 8)", async () => {
    // Chuyển 3 sang CN2 để có đúng ví dụ 5 / 3
    const t = await as("warehouse").post("/stock/transfers", { fromStoreId: cn1, toStoreId: cn2, lines: [{ sku: "mgex1", qty: 3 }], note: "Bổ sung" });
    assert.equal(t.status, 201);
    assert.equal(t.body.data.slip, "CK0001");
    assert.deepEqual([await qtyAt("MGEX1", cn1), await qtyAt("MGEX1", cn2), await total("MGEX1")], [5, 3, 8]);

    const m = (await as("warehouse").get("/stock/branches?q=strike")).body;
    assert.deepEqual(m.data[0].byBranch, { [cn1]: 5, [cn2]: 3, [cn3]: 0 });
    assert.equal(m.data[0].stock, 8);
    assert.equal(m.meta.totals.all, 11);
    assert.equal(m.meta.branches.length, 3);

    // Nhập về CN3
    const imp = await as("warehouse").post("/stock/imports", { supplierId: ncc, storeId: cn3, lines: [{ sku: "KIT2", qty: 4, unitCost: 55000 }] });
    assert.equal(imp.status, 201);
    assert.deepEqual([await qtyAt("KIT2", cn3), await qtyAt("KIT2", cn1), await total("KIT2")], [4, 3, 7]);
    assert.equal(imp.body.data.moves[0].storeId, String(cn3));
    // Nhập không gửi chi nhánh → chi nhánh mặc định
    await as("warehouse").post("/stock/imports", { supplierId: ncc, lines: [{ sku: "KIT2", qty: 1, unitCost: 55000 }] });
    assert.equal(await qtyAt("KIT2", cn1), 4);
    // Chi nhánh không tồn tại
    const bad = await as("warehouse").post("/stock/imports", { supplierId: ncc, storeId: String(new mongoose.Types.ObjectId()), lines: [{ sku: "KIT2", qty: 1, unitCost: 1 }] });
    assert.equal(bad.body.error.details.fields.storeId, "Chi nhánh không tồn tại.");
  });

  test("chuyển kho: thiếu hàng → 422 INSUFFICIENT_STOCK, cùng chi nhánh → 400; lịch sử điều chuyển", async () => {
    const short = await as("warehouse").post("/stock/transfers", { fromStoreId: cn2, toStoreId: cn3, lines: [{ sku: "MGEX1", qty: 4 }] });
    assert.equal(short.status, 422);
    assert.equal(short.body.error.code, "INSUFFICIENT_STOCK");
    assert.deepEqual(short.body.error.details.items, [{ sku: "MGEX1", available: 3 }]);
    const same = await as("warehouse").post("/stock/transfers", { fromStoreId: cn2, toStoreId: cn2, lines: [{ sku: "MGEX1", qty: 1 }] });
    assert.equal(same.status, 400);

    const hist = (await as("owner").get(`/stock/transfers?storeId=${cn2}`)).body;
    assert.equal(hist.meta.total, 1);
    assert.deepEqual([hist.data[0].fromName, hist.data[0].toName, hist.data[0].lines[0].qty, hist.data[0].by], ["CN Đống Đa", "CN Phú Nhuận", 3, "NV warehouse"]);
    const moves = (await as("owner").get("/stock-moves?q=CK0001")).body.data;
    assert.deepEqual(moves.map((m) => m.qty).sort(), [-3, 3]);
    assert.equal((await AuditLog.findOne({ action: "Chuyển kho" })).detail, "CK0001 · CN Đống Đa → CN Phú Nhuận · 1 dòng");
  });

  test("kiểm kê từng kho: chỉ đổi chi nhánh được đếm, tổng đổi theo chênh lệch", async () => {
    const r = await as("warehouse").post("/stock/adjustments", { sku: "MGEX1", storeId: cn2, actual: 2, note: "Vỡ hộp" });
    assert.equal(r.status, 201);
    assert.equal(r.body.data.move.qty, -1);
    assert.deepEqual([await qtyAt("MGEX1", cn1), await qtyAt("MGEX1", cn2), await total("MGEX1")], [5, 2, 7]);
    assert.equal((await AuditLog.findOne({ action: "Kiểm kho" })).detail, `${r.body.data.slip} · MGEX1 @ CN Phú Nhuận: 3 → 2`);
    // Kiểm ở chi nhánh chưa có dòng nào
    const z = await as("warehouse").post("/stock/adjustments", { sku: "MGEX1", storeId: cn3, actual: 1 });
    assert.equal(z.status, 201);
    assert.deepEqual([await qtyAt("MGEX1", cn3), await total("MGEX1")], [1, 8]);
  });

  test("xuất khác theo chi nhánh: trừ chi nhánh + tổng, phiếu XH", async () => {
    const r = await as("warehouse").post("/stock/exports", { storeId: cn1, lines: [{ sku: "MGEX1", qty: 1 }], reason: "Hàng trưng bày hỏng" });
    assert.equal(r.status, 201);
    assert.equal(r.body.data.slip, "XH0001");
    assert.deepEqual([await qtyAt("MGEX1", cn1), await total("MGEX1")], [4, 7]);
    const over = await as("warehouse").post("/stock/exports", { storeId: cn3, lines: [{ sku: "MGEX1", qty: 9 }], reason: "x" });
    assert.equal(over.body.error.code, "INSUFFICIENT_STOCK");
    assert.equal((await as("warehouse").post("/stock/exports", { storeId: cn1, lines: [{ sku: "MGEX1", qty: 1 }] })).status, 400);
  });

  test("bán hàng: nhận tại cửa hàng lấy ở cửa hàng đó trước; hủy đơn trả đúng chi nhánh", async () => {
    // MGEX1: CN1 4, CN2 2, CN3 1 (tổng 7). Đơn nhận tại CN2 mua 3 → CN2 2 + CN1 1
    const body = {
      items: [{ sku: "MGEX1", qty: 3, price: 5000000 }],
      customer: { name: "Khách", phone: "0901234567", email: "k@t.vn" },
      method: "PICKUP", storeId: String(cn2), payment: "VIETQR",
    };
    const o = (await request(app).post(`${P}/orders`).send(body)).body.data;
    const auth = (p, b) => as("owner").post(`/orders/${o.code}/${p}`, b);
    await auth("status", { ship: "PROCESSING" });
    const d = await auth("status", { ship: "DELIVERED" });
    assert.equal(d.status, 200);
    assert.deepEqual([await qtyAt("MGEX1", cn1), await qtyAt("MGEX1", cn2), await qtyAt("MGEX1", cn3), await total("MGEX1")], [3, 0, 1, 4]);
    const sale = await StockMove.find({ orderCode: o.code, type: "SALE" });
    assert.deepEqual(sale.map((m) => [String(m.storeId), m.qty]).sort(), [[String(cn1), -1], [String(cn2), -2]].sort());

    // Đơn giao tận nơi, đã xuất kho, rồi hủy → hoàn đúng chi nhánh
    const o2 = (await request(app).post(`${P}/orders`).send({ ...body, method: "SHIP", storeId: undefined, province: "Hà Nội", address: "x", items: [{ sku: "MGEX1", qty: 2, price: 5000000 }] })).body.data;
    await as("owner").post(`/orders/${o2.code}/status`, { ship: "PROCESSING" });
    await as("owner").post(`/orders/${o2.code}/status`, { ship: "SHIPPING", track: "T1" });
    assert.deepEqual([await qtyAt("MGEX1", cn1), await total("MGEX1")], [1, 2]);
    await as("owner").post(`/orders/${o2.code}/cancel`, { reason: "Khách không nhận" });
    assert.deepEqual([await qtyAt("MGEX1", cn1), await qtyAt("MGEX1", cn3), await total("MGEX1")], [3, 1, 4]);
  });

  test("không xóa được cửa hàng còn hàng", async () => {
    const r = await as("owner").del(`/stores/${cn3}`);
    assert.equal(r.status, 409);
    assert.match(r.body.error.message, /còn hàng/);
  });
});

// Test hàng Order / đặt trước (API.md §7.19, §8.20) trên DB riêng.
process.env.NODE_ENV = "test";
process.env.SMTP_HOST = ""; // không gửi email thật khi test
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-preorders";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";
process.env.VIETQR_WEBHOOK_SECRET = "whsec_test";

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";

const { default: app } = await import("../src/app.js");
const { Category } = await import("../src/modules/categories/category.model.js");
const { Product } = await import("../src/modules/products/product.model.js");
const { Staff } = await import("../src/modules/staff/staff.model.js");
const { Store } = await import("../src/modules/stores/store.model.js");
const { Supplier } = await import("../src/modules/suppliers/supplier.model.js");
const { Order } = await import("../src/modules/orders/order.model.js");
const { Preorder } = await import("../src/modules/preorders/preorder.model.js");
const { BranchStock } = await import("../src/modules/branches/branchStock.model.js");
const { AuditLog } = await import("../src/modules/audit/auditLog.model.js");
const { migratePreorders } = await import("../src/config/migrations.modules.js");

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
  patch: (path, body) => request(app).patch(P + "/admin" + path).set("Authorization", `Bearer ${tok[who]}`).send(body),
});
const buy = (sku, qty = 1, over = {}) =>
  request(app).post(`${P}/orders`).send({
    items: [{ sku, qty, price: 1000000 }],
    customer: { name: `Khách ${sku}`, phone: "0901234567", email: "k@test.vn" },
    method: "SHIP", province: "Đà Nẵng", address: "1 Bạch Đằng", payment: "VIETQR",
    ...over,
  });
const hook = (body) => {
  const raw = JSON.stringify(body);
  const sig = crypto.createHmac("sha256", "whsec_test").update(raw).digest("hex");
  return request(app).post(`${P}/webhooks/vietqr`).set("Content-Type", "application/json").set("X-Signature", sig).send(raw);
};

describe("đặt trước (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  let cn1, cn2, ncc, camp;

  before(async () => {
    await mongoose.connection.db.dropDatabase();
    await Category.create({ slug: "mb", name: "Metal Build" });
    await Product.create([
      { sku: "MB1", slug: "mb-1", name: "Metal Build Strike", brand: "Bandai", category: "mb", price: 1000000, cost: 700000, stock: 0 },
      { sku: "OLD1", slug: "old-1", name: "Old Preorder", brand: "Bandai", category: "mb", price: 1000000, cost: 700000, stock: 0, isPreorder: true, deposit: 300000, releaseDate: "2027-01" },
    ]);
    cn1 = (await Store.create({ name: "CN Đống Đa", province: "Hà Nội", address: "a" }))._id;
    await new Promise((r) => setTimeout(r, 5));
    cn2 = (await Store.create({ name: "CN Phú Nhuận", province: "HCM", address: "b" }))._id;
    ncc = (await Supplier.create({ code: "NCC001", name: "Bandai VN" }))._id;
    for (const [email, role] of [["owner@t.vn", "owner"], ["sales@t.vn", "sales"], ["kho@t.vn", "warehouse"], ["bt@t.vn", "editor"]]) {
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

  test("migration: sản phẩm đặt trước cũ + đơn cọc cũ → đợt OPEN, đơn được gắn vào đợt", async () => {
    const o = (await buy("OLD1")).body.data;
    assert.equal(o.depositDue, 300000 + 39000);
    const r = await migratePreorders();
    assert.equal(r.created, 1);
    assert.equal((await migratePreorders()).created, 0);
    const c = await Preorder.findOne({ sku: "OLD1" });
    assert.deepEqual([c.status, c.deposit, c.slots], ["OPEN", 300000, 0]);
    const ord = await Order.findOne({ code: o.code });
    assert.equal(String(ord.items[0].preorderId), String(c._id));
  });

  test("mở đợt: quyền, cọc < giá bán, không trùng đợt; sản phẩm thành hàng đặt trước", async () => {
    const body = { sku: "mb1", slots: 2, deposit: 300000, expectedAt: "2027-02-15", cancelPolicy: { refundPercent: 50, note: "Hoàn 50% cọc" } };
    assert.equal((await as("sales").post("/preorders", body)).status, 403);
    assert.equal((await as("editor").get("/preorders")).status, 403);
    assert.equal((await as("warehouse").get("/preorders")).status, 200);
    const tooHigh = await as("owner").post("/preorders", { ...body, deposit: 1000000 });
    assert.match(tooHigh.body.error.details.fields.deposit, /nhỏ hơn giá bán/);

    const r = await as("owner").post("/preorders", body);
    assert.equal(r.status, 201);
    camp = r.body.data;
    assert.deepEqual([camp.code, camp.status, camp.remainingSlots, camp.expectedAt], ["DT0002", "OPEN", 2, "2027-02-15"]);
    const p = await Product.findOne({ sku: "MB1" });
    assert.deepEqual([p.isPreorder, p.deposit, p.releaseDate], [true, 300000, "2027-02"]);
    assert.equal((await as("owner").post("/preorders", body)).status, 409);
    assert.match((await AuditLog.findOne({ action: "Mở đợt đặt trước" })).detail, /DT0002 · MB1 · cọc 300\.000₫ · 2 suất/);
  });

  let o1, o2;
  test("khách đặt + cọc: giữ suất, hết suất thì báo lỗi; xác nhận cọc thủ công", async () => {
    o1 = (await buy("MB1")).body.data;
    o2 = (await buy("MB1")).body.data;
    const full = await buy("MB1");
    assert.equal(full.status, 422);
    assert.equal(full.body.error.code, "OUT_OF_STOCK");
    assert.match(full.body.error.message, /hết suất/);

    // o1 cọc qua VietQR, o2 nhân viên xác nhận cọc tại quầy
    await hook({ transactionId: "FT-C1", amount: o1.depositDue, addInfo: o1.code }).expect(200);
    const c = await as("sales").post(`/preorders/${camp.id}/orders/${o2.code}/confirm-deposit`);
    assert.equal(c.status, 200);
    assert.equal(c.body.data.order.paid, "DEPOSITED");
    assert.equal((await as("sales").post(`/preorders/${camp.id}/orders/${o2.code}/confirm-deposit`)).status, 409);

    const d = (await as("sales").get(`/preorders/${camp.id}`)).body.data;
    assert.deepEqual([d.reserved, d.remainingSlots, d.orderCount, d.depositReceived], [2, 0, 2, o1.depositDue + o2.depositDue]);
    assert.equal(d.remainingDue, o1.total + o2.total - o1.depositDue - o2.depositDue);
    assert.deepEqual(d.orders.map((x) => x.paid), ["DEPOSITED", "DEPOSITED"]);
    // Không giảm suất dưới số đã đặt
    const low = await as("owner").patch(`/preorders/${camp.id}`, { slots: 1 });
    assert.match(low.body.error.details.fields.slots, /không thể giảm/);
  });

  test("đóng nhận cọc → NCC phát hành → nhập kho chi nhánh → báo khách → thu phần còn lại", async () => {
    assert.equal((await as("warehouse").post(`/preorders/${camp.id}/status`, { status: "CLOSED" })).status, 403);
    const closed = await as("owner").post(`/preorders/${camp.id}/status`, { status: "CLOSED" });
    assert.equal(closed.body.data.status, "CLOSED");
    assert.equal((await Product.findOne({ sku: "MB1" })).deposit, null);
    assert.equal((await buy("MB1")).status, 422); // hết nhận cọc: hết hàng

    // Thông báo khi hàng chưa về → lỗi
    assert.equal((await as("sales").post(`/preorders/${camp.id}/notify`)).status, 409);
    const rel = await as("warehouse").post(`/preorders/${camp.id}/status`, { status: "RELEASED" });
    assert.equal(rel.body.data.status, "RELEASED");

    assert.equal((await as("sales").post(`/preorders/${camp.id}/receive`, { supplierId: ncc, qty: 2, unitCost: 700000 })).status, 403);
    const rec = await as("warehouse").post(`/preorders/${camp.id}/receive`, { supplierId: ncc, storeId: cn2, qty: 2, unitCost: 700000 });
    assert.equal(rec.status, 201);
    assert.match(rec.body.data.slip, /^PN/);
    assert.equal(rec.body.data.campaign.status, "ARRIVED");
    assert.equal((await Product.findOne({ sku: "MB1" })).stock, 2);
    assert.equal((await BranchStock.findOne({ sku: "MB1", storeId: cn2 })).qty, 2);
    assert.equal((await BranchStock.findOne({ sku: "MB1", storeId: cn1 }))?.qty ?? 0, 0);

    const n = await as("sales").post(`/preorders/${camp.id}/notify`);
    assert.equal(n.body.data.notified, 2);
    assert.equal((await as("sales").post(`/preorders/${camp.id}/notify`)).body.data.notified, 0); // không báo lại
    assert.match((await Order.findOne({ code: o1.code })).log.at(-1).msg, /phần còn lại/);

    // Khách 1 trả nốt qua VietQR
    await hook({ transactionId: "FT-R1", amount: o1.total - o1.depositDue, addInfo: o1.code }).expect(200);
    assert.equal((await Order.findOne({ code: o1.code })).paid, "PAID");
    const d = (await as("sales").get(`/preorders/${camp.id}`)).body.data;
    assert.ok(d.orders.every((x) => x.notified));
    assert.equal(d.remainingDue, o2.total - o2.depositDue);
  });

  test("hủy cọc theo chính sách (hoàn 50%), không hoàn tất khi còn đơn chưa giao", async () => {
    const r = await as("sales").post(`/preorders/${camp.id}/orders/${o2.code}/cancel`, { reason: "Khách không lấy" });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.refunded, Math.round(o2.depositDue / 2));
    assert.deepEqual([r.body.data.order.ship, r.body.data.order.paid], ["CANCELLED", "REFUNDED"]);
    assert.match((await AuditLog.findOne({ action: "Hủy cọc" })).detail, /hoàn/);

    assert.equal((await as("owner").post(`/preorders/${camp.id}/complete`)).status, 409);
    // Giao đơn 1 → hoàn tất đợt, sản phẩm thôi là hàng đặt trước
    for (const ship of ["PROCESSING", "SHIPPING", "DELIVERED"]) {
      const s = await as("owner").post(`/orders/${o1.code}/status`, { ship, ...(ship === "SHIPPING" ? { track: "T1" } : {}) });
      assert.equal(s.status, 200, JSON.stringify(s.body));
    }
    const done = await as("owner").post(`/preorders/${camp.id}/complete`);
    assert.equal(done.body.data.status, "COMPLETED");
    const p = await Product.findOne({ sku: "MB1" });
    assert.deepEqual([p.isPreorder, p.stock], [false, 1]);
  });

  test("hủy đợt: chặn khi còn đơn, hoàn 0% thì ghi log không hoàn cọc", async () => {
    const old = await Preorder.findOne({ sku: "OLD1" });
    assert.equal((await as("owner").post(`/preorders/${old.id}/cancel`)).status, 409);
    const [ord] = await Order.find({ "items.preorderId": old._id });
    await hook({ transactionId: "FT-OLD", amount: ord.depositDue, addInfo: ord.code }).expect(200);
    const r = await as("owner").post(`/preorders/${old.id}/orders/${ord.code}/cancel`, { reason: "Hết hàng NCC" });
    assert.equal(r.body.data.refunded, 0);
    assert.equal(r.body.data.order.log.at(-1).msg, "Không hoàn cọc theo chính sách hủy");
    const c = await as("owner").post(`/preorders/${old.id}/cancel`);
    assert.equal(c.body.data.status, "CANCELLED");
    assert.equal((await Product.findOne({ sku: "OLD1" })).isPreorder, false);
    const list = (await as("warehouse").get("/preorders?status=CANCELLED,COMPLETED")).body.data;
    assert.equal(list.length, 2);
  });
});

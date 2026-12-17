// Test quản lý thanh toán (API.md §7.18, §8.19) trên DB riêng.
process.env.NODE_ENV = "test";
process.env.SMTP_HOST = ""; // không gửi email thật khi test
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-payments";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";
process.env.VIETQR_WEBHOOK_SECRET = "whsec_test";
process.env.VNPAY_TMN_CODE = "TESTTMN1";
process.env.VNPAY_HASH_SECRET = "TESTSECRETTESTSECRETTESTSECRET12";
process.env.VNPAY_URL = "https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html";
process.env.VNPAY_RETURN_URL = "http://localhost:3000/dat-hang-thanh-cong";

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";

const { default: app } = await import("../src/app.js");
const { Category } = await import("../src/modules/categories/category.model.js");
const { Product } = await import("../src/modules/products/product.model.js");
const { Staff } = await import("../src/modules/staff/staff.model.js");
const { Order } = await import("../src/modules/orders/order.model.js");
const { PaymentTransaction } = await import("../src/modules/payments/paymentTransaction.model.js");
const { WebhookLog } = await import("../src/modules/payments/webhookLog.model.js");
const { AuditLog } = await import("../src/modules/audit/auditLog.model.js");
const { migratePayments } = await import("../src/config/migrations.modules.js");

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
});
const orderBody = (over = {}) => ({
  items: [{ sku: "KIT1", qty: 1, price: 500000 }],
  customer: { name: "Khách Test", phone: "0901234567", email: "guest@test.vn" },
  method: "SHIP",
  province: "Đà Nẵng",
  address: "1 Bạch Đằng",
  payment: "VIETQR",
  ...over,
});
const place = async (over) => (await request(app).post(`${P}/orders`).send(orderBody(over))).body.data;
const hook = (body, secret = "whsec_test") => {
  const raw = JSON.stringify(body);
  const sig = crypto.createHmac("sha256", secret).update(raw).digest("hex");
  return request(app).post(`${P}/webhooks/vietqr`).set("Content-Type", "application/json").set("X-Signature", sig).send(raw);
};
const txsOf = (code) => PaymentTransaction.find({ orderCode: code }).sort({ createdAt: 1, _id: 1 });

describe("thanh toán (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  before(async () => {
    await mongoose.connection.db.dropDatabase();
    await Category.create({ slug: "hg", name: "HG" });
    await Product.create([
      { sku: "KIT1", slug: "kit-1", name: "Kit 1", brand: "Bandai", category: "hg", price: 500000, cost: 300000, stock: 50 },
      { sku: "PRE1", slug: "pre-1", name: "Pre 1", brand: "Yili", category: "hg", price: 680000, cost: 400000, stock: 0, isPreorder: true, deposit: 200000, releaseDate: "2027-03" },
    ]);
    for (const [email, role] of [["owner@t.vn", "owner"], ["sales@t.vn", "sales"], ["kho@t.vn", "warehouse"]]) {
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

  test("quyền: kho không vào được; bán hàng xem được nhưng không đối soát", async () => {
    assert.equal((await as("warehouse").get("/payments")).status, 403);
    assert.equal((await as("sales").get("/payments")).status, 200);
    assert.equal((await as("sales").get("/payments/reconciliation")).status, 403);
    assert.equal((await as("owner").post("/payments/sandbox", { orderCode: "WEB1", method: "VIETQR", outcome: "SUCCESS" })).status, 404); // đã bỏ mô phỏng
  });

  test("VietQR: đặt đơn mở giao dịch chờ, webhook đúng tiền → SUCCESS, có lịch sử webhook", async () => {
    const o = await place();
    let [tx] = await txsOf(o.code);
    assert.deepEqual([tx.status, tx.method, tx.kind, tx.source, tx.amountDue], ["PENDING", "VIETQR", "FULL", "CHECKOUT", o.total]);
    assert.ok(tx.expiresAt > new Date());

    // Sai chữ ký → ghi lịch sử INVALID, không đổi đơn
    assert.equal((await hook({ transactionId: "FT1", amount: o.total, addInfo: o.code }, "sai")).status, 401);
    await hook({ transactionId: "FT1", amount: o.total, addInfo: o.code }).expect(200);
    await hook({ transactionId: "FT1", amount: o.total, addInfo: o.code }).expect(200); // gửi lại
    [tx] = await txsOf(o.code);
    assert.deepEqual([tx.status, tx.amountReceived, tx.bankRef, tx.source], ["SUCCESS", o.total, "FT1", "WEBHOOK"]);
    assert.equal((await txsOf(o.code)).length, 1);
    assert.equal((await Order.findOne({ code: o.code })).paid, "PAID");

    const logs = (await as("sales").get(`/payments/webhooks?q=${o.code}`)).body.data;
    assert.deepEqual(logs.map((l) => l.result).sort(), ["DUPLICATE", "PAID"]);
    const invalid = (await as("sales").get("/payments/webhooks?result=INVALID")).body.data;
    assert.equal(invalid.length, 1);
    assert.equal(invalid[0].signatureOk, false);
    // Không lộ chữ ký / trường nội bộ
    assert.equal(logs[0].migratedFrom, undefined);

    // Chuyển thiếu tiền → giao dịch thất bại có tiền về (MONEY_NOT_APPLIED khi đối soát)
    const o2 = await place();
    await hook({ transactionId: "FT2", amount: 1000, addInfo: o2.code }).expect(200);
    const failed = (await txsOf(o2.code)).find((t) => t.status === "FAILED");
    assert.equal(failed.amountReceived, 1000);
    const rec = (await as("owner").get("/payments/reconciliation")).body.data;
    assert.ok(rec.issues.some((i) => i.type === "MONEY_NOT_APPLIED" && i.orderCode === o2.code));
    // Không khớp đơn nào
    await hook({ transactionId: "FT3", amount: 99000, addInfo: "chuyen tien" }).expect(200);
    const rec2 = (await as("owner").get("/payments/reconciliation")).body.data;
    assert.ok(rec2.issues.some((i) => i.type === "UNMATCHED" && i.amount === 99000));
    assert.equal(rec2.byMethod.find((m) => m.method === "VIETQR").received, o.total);
  });

  test("đặt cọc: webhook nhận cọc (DEPOSIT) rồi webhook phần còn lại (REMAINDER) → PAID", async () => {
    const o = await place({ items: [{ sku: "PRE1", qty: 1, price: 680000 }] });
    await hook({ transactionId: "FTD1", amount: o.depositDue, addInfo: o.code }).expect(200);
    let ord = await Order.findOne({ code: o.code });
    assert.equal(ord.paid, "DEPOSITED");
    const remaining = o.total - o.depositDue;
    await hook({ transactionId: "FTD2", amount: remaining, addInfo: o.code }).expect(200);
    ord = await Order.findOne({ code: o.code });
    assert.equal(ord.paid, "PAID");
    assert.match(ord.log.at(-1).msg, /phần còn lại/);
    const ok = (await txsOf(o.code)).filter((t) => t.status === "SUCCESS");
    assert.deepEqual(ok.map((t) => [t.kind, t.amountReceived]), [["DEPOSIT", o.depositDue], ["REMAINDER", remaining]]);

    const sum = (await as("sales").get(`/payments/orders/${o.code}`)).body.data;
    assert.deepEqual([sum.received, sum.remaining, sum.transactions.length >= 2], [o.total, 0, true]);
  });

  test("thu tiền thủ công: thiếu tiền bị chặn, đủ cọc → DEPOSITED, phần còn lại → PAID", async () => {
    const o = await place({ items: [{ sku: "PRE1", qty: 1, price: 680000 }], payment: "VIETQR" });
    const low = await as("sales").post(`/payments/orders/${o.code}/collect`, { method: "CASH", amount: 1000 });
    assert.equal(low.status, 400);
    assert.match(low.body.error.details.fields.amount, /Cần thu ít nhất/);

    const dep = await as("sales").post(`/payments/orders/${o.code}/collect`, { method: "CASH", amount: o.depositDue });
    assert.equal(dep.status, 201);
    assert.deepEqual([dep.body.data.transaction.kind, dep.body.data.order.paid], ["DEPOSIT", "DEPOSITED"]);
    // Giao dịch chờ VietQR được đóng khi đã thu bằng cách khác
    assert.equal((await txsOf(o.code)).find((t) => t.source === "CHECKOUT").status, "EXPIRED");

    const rest = await as("sales").post(`/payments/orders/${o.code}/collect`, { method: "BANK", amount: o.total - o.depositDue, bankRef: "FT-QUAY" });
    assert.deepEqual([rest.body.data.transaction.kind, rest.body.data.order.paid, rest.body.data.order.remaining], ["REMAINDER", "PAID", 0]);
    assert.equal((await as("sales").post(`/payments/orders/${o.code}/collect`, { method: "CASH", amount: 1 })).status, 409);
    assert.match((await AuditLog.findOne({ action: "Ghi nhận thanh toán" })).detail, /^GD\d+ · WEB\d+ · /);
  });

  test("hoàn tiền: chỉ đơn đã hủy, không vượt số đã thu; đơn thành REFUNDED", async () => {
    const o = await place();
    await hook({ transactionId: "FTR1", amount: o.total, addInfo: o.code }).expect(200);
    const notCancelled = await as("sales").post("/payments/refunds", { orderCode: o.code, amount: 1000, method: "BANK", reason: "x" });
    assert.equal(notCancelled.status, 409);
    await as("owner").post(`/orders/${o.code}/cancel`, { reason: "Khách đổi ý" });

    const rec = (await as("owner").get("/payments/reconciliation")).body.data;
    assert.ok(rec.issues.some((i) => i.type === "REFUND_DUE" && i.orderCode === o.code));

    const over = await as("sales").post("/payments/refunds", { orderCode: o.code, amount: o.total + 1, method: "BANK", reason: "x" });
    assert.match(over.body.error.details.fields.amount, /tối đa/);
    const r = await as("sales").post("/payments/refunds", { orderCode: o.code, amount: o.total, method: "BANK", bankRef: "HT01", reason: "Khách đổi ý" });
    assert.equal(r.status, 201);
    assert.deepEqual([r.body.data.transaction.kind, r.body.data.transaction.status, r.body.data.order.paid, r.body.data.order.refunded], ["REFUND", "SUCCESS", "REFUNDED", o.total]);
    const list = (await as("sales").get("/payments?kind=REFUND")).body;
    assert.equal(list.data.length, 1);
    assert.equal(list.meta.sums.refunded, o.total);
  });

  test("danh sách: lọc trạng thái thực tế (PENDING quá hạn = EXPIRED), đối soát giao dịch", async () => {
    const o = await place();
    await PaymentTransaction.updateOne({ orderCode: o.code, status: "PENDING" }, { expiresAt: new Date(Date.now() - 1000) });
    const exp = (await as("sales").get(`/payments?status=EXPIRED&q=${o.code}`)).body;
    assert.equal(exp.data.length, 1);
    assert.equal(exp.data[0].effectiveStatus, "EXPIRED");
    assert.equal((await as("sales").get(`/payments?status=PENDING&q=${o.code}`)).body.data.length, 0);
    assert.equal(typeof exp.meta.counts.SUCCESS, "number");
    assert.equal(exp.meta.sandbox, undefined);

    const success = (await as("sales").get("/payments?status=SUCCESS&limit=1")).body.data[0];
    const r = await as("owner").post(`/payments/${success.id}/reconcile`, { note: "Khớp sao kê" });
    assert.deepEqual([r.body.data.reconciled, r.body.data.reconciledBy], [true, "NV owner"]);
    assert.equal((await as("sales").get("/payments?reconciled=true")).body.data.length, 1);
    const undo = await as("owner").post(`/payments/${success.id}/reconcile`, { reconciled: false });
    assert.equal(undo.body.data.reconciled, false);
    assert.equal((await AuditLog.countDocuments({ action: { $in: ["Đối soát giao dịch", "Bỏ đối soát giao dịch"] } })), 2);
  });

  test("migration: đơn cũ không có giao dịch được tạo giao dịch MIGRATION, chạy lại không nhân đôi", async () => {
    const o = await place();
    await PaymentTransaction.deleteMany({ orderCode: o.code });
    await Order.updateOne({ code: o.code }, { paid: "PAID" });
    const u = await place();
    await PaymentTransaction.deleteMany({ orderCode: u.code });

    await migratePayments();
    const [m] = await txsOf(o.code);
    assert.deepEqual([m.source, m.status, m.amountReceived], ["MIGRATION", "SUCCESS", o.total]);
    assert.equal((await txsOf(u.code))[0].status, "PENDING");
    const n = await PaymentTransaction.countDocuments();
    await migratePayments();
    assert.equal(await PaymentTransaction.countDocuments(), n);
  });
});

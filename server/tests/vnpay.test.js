// Test thanh toán VNPay (API.md §6.5, §6.7, §8.15) trên DB riêng, giả lập VNPay gọi về bằng chữ ký thật.
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-vnpay";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";
process.env.VNPAY_TMN_CODE = "TESTTMN1";
process.env.VNPAY_HASH_SECRET = "TESTSECRETTESTSECRETTESTSECRET12";
process.env.VNPAY_URL = "https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html";
process.env.VNPAY_RETURN_URL = "http://localhost:3000/dat-hang-thanh-cong";

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";

const { default: app } = await import("../src/app.js");
const { Category } = await import("../src/modules/categories/category.model.js");
const { Product } = await import("../src/modules/products/product.model.js");
const { Order } = await import("../src/modules/orders/order.model.js");
const vnpay = await import("../src/modules/orders/vnpay.js");

test("vnpay: URL thanh toán đúng tham số và chữ ký tự kiểm tra lại được", () => {
  const url = new URL(vnpay.buildPayUrl({ code: "WEB100", amount: 539000, ip: "::1", now: new Date("2026-12-08T06:00:00Z") }));
  assert.equal(url.origin + url.pathname, "https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html");
  const q = Object.fromEntries(url.searchParams);
  assert.equal(q.vnp_TmnCode, "TESTTMN1");
  assert.equal(q.vnp_Amount, "53900000");
  assert.equal(q.vnp_IpAddr, "127.0.0.1");
  assert.equal(q.vnp_CreateDate, "20261208130000"); // GMT+7
  assert.equal(q.vnp_ExpireDate, "20261208131500");
  assert.equal(q.vnp_ReturnUrl, "http://localhost:3000/dat-hang-thanh-cong/WEB100");
  assert.equal(vnpay.codeFromTxnRef(q.vnp_TxnRef), "WEB100");
  assert.ok(vnpay.verifyParams(q));
  assert.ok(!vnpay.verifyParams({ ...q, vnp_Amount: "100" }));
});

let dbOk = true;
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 1500 });
} catch {
  dbOk = false;
}

const api = request(app);
const P = "/api/v1";
const orderBody = {
  items: [{ sku: "KIT1", qty: 1, price: 500000 }],
  customer: { name: "Khách Test", phone: "0901234567", email: "guest@test.vn" },
  method: "SHIP",
  province: "Đà Nẵng",
  address: "1 Bạch Đằng",
  payment: "VNPAY",
};

/** Query giống VNPay gửi về sau khi khách thanh toán, ký bằng secret test. */
function vnpReply(txnRef, amount, { code = "00", status = code, transNo = "14700001" } = {}) {
  const p = {
    vnp_Amount: String(amount * 100),
    vnp_BankCode: "NCB",
    vnp_OrderInfo: "Thanh toan don hang",
    vnp_PayDate: "20261208130500",
    vnp_ResponseCode: code,
    vnp_TmnCode: "TESTTMN1",
    vnp_TransactionNo: transNo,
    vnp_TransactionStatus: status,
    vnp_TxnRef: txnRef,
  };
  return { ...p, vnp_SecureHash: vnpay.signParams(p) };
}

describe("VNPay (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  before(async () => {
    await mongoose.connection.db.dropDatabase();
    await Category.create({ slug: "hg", name: "HG" });
    await Product.create({ sku: "KIT1", slug: "kit-1", name: "Kit 1", brand: "Bandai", category: "hg", price: 500000, cost: 300000, stock: 5 });
  });
  after(() => mongoose.disconnect());

  test("đặt đơn VNPay trả payUrl; return thành công → PAID, gọi lại / IPN trùng không đổi gì", async () => {
    const r = await api.post(`${P}/orders`).send(orderBody);
    assert.equal(r.status, 201);
    const { code, total, accessKey } = r.body.data;
    assert.equal(r.body.data.payment, "VNPAY");
    const pay = new URL(r.body.data.paymentInfo.vnpay.payUrl);
    const ref = pay.searchParams.get("vnp_TxnRef");
    assert.equal(vnpay.codeFromTxnRef(ref), code);

    // GET /orders/:code không kèm payUrl (URL chỉ tạo khi đặt hoặc khi khách bấm thanh toán lại)
    assert.equal((await api.get(`${P}/orders/${code}`).query({ key: accessKey })).body.data.paymentInfo, undefined);

    const ret = await api.get(`${P}/orders/vnpay-return`).query(vnpReply(ref, total));
    assert.equal(ret.status, 200);
    assert.deepEqual(ret.body.data, { code, paid: true, message: "Thanh toán VNPay thành công." });
    const o = await Order.findOne({ code });
    assert.equal(o.paid, "PAID");
    assert.match(o.log.at(-1).msg, /^VNPay: nhận 539\.000₫ · GD 14700001 · NCB$/);

    assert.equal((await api.get(`${P}/orders/vnpay-return`).query(vnpReply(ref, total))).body.data.paid, true);
    const ipn = await api.get(`${P}/webhooks/vnpay/ipn`).query(vnpReply(ref, total));
    assert.deepEqual(ipn.body, { RspCode: "02", Message: "Order already confirmed" });
    assert.equal((await Order.findOne({ code })).log.filter((l) => l.msg.startsWith("VNPay")).length, 1);

    // Đã trả rồi thì không tạo URL mới
    assert.equal((await api.post(`${P}/orders/${code}/vnpay`).query({ key: accessKey })).status, 409);
  });

  test("khách hủy trên VNPay → đơn vẫn chờ thanh toán, tạo được URL mới; IPN thành công sau đó → PAID", async () => {
    const r = await api.post(`${P}/orders`).send(orderBody);
    const { code, total, accessKey } = r.body.data;
    const ref = new URL(r.body.data.paymentInfo.vnpay.payUrl).searchParams.get("vnp_TxnRef");

    const ret = await api.get(`${P}/orders/vnpay-return`).query(vnpReply(ref, total, { code: "24", status: "02", transNo: "0" }));
    assert.deepEqual(ret.body.data, { code, paid: false, message: "Bạn đã hủy giao dịch." });
    assert.equal((await Order.findOne({ code })).paid, "UNPAID");

    assert.equal((await api.post(`${P}/orders/${code}/vnpay`)).status, 404); // thiếu key
    const again = await api.post(`${P}/orders/${code}/vnpay`).query({ key: accessKey });
    assert.equal(again.status, 200);
    const ref2 = new URL(again.body.data.payUrl).searchParams.get("vnp_TxnRef");
    assert.equal(vnpay.codeFromTxnRef(ref2), code);

    const ipn = await api.get(`${P}/webhooks/vnpay/ipn`).query(vnpReply(ref2, total, { transNo: "14700002" }));
    assert.deepEqual(ipn.body, { RspCode: "00", Message: "Confirm Success" });
    assert.equal((await Order.findOne({ code })).paid, "PAID");
  });

  test("sai chữ ký / sai số tiền / không có đơn bị từ chối", async () => {
    const r = await api.post(`${P}/orders`).send(orderBody);
    const { code, total } = r.body.data;
    const ref = new URL(r.body.data.paymentInfo.vnpay.payUrl).searchParams.get("vnp_TxnRef");

    const forged = { ...vnpReply(ref, total), vnp_Amount: "100" };
    assert.equal((await api.get(`${P}/orders/vnpay-return`).query(forged)).status, 400);
    assert.equal((await api.get(`${P}/webhooks/vnpay/ipn`).query(forged)).body.RspCode, "97");
    assert.equal((await api.get(`${P}/webhooks/vnpay/ipn`).query(vnpReply(ref, total - 1000))).body.RspCode, "04");
    assert.equal((await api.get(`${P}/webhooks/vnpay/ipn`).query(vnpReply("WEB999999T1", total))).body.RspCode, "01");
    assert.equal((await Order.findOne({ code })).paid, "UNPAID");
  });
});

// Email xác nhận đặt hàng (API.md §8.22): COD khi tạo đơn, VNPay khi thanh toán thành công. DB riêng.
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-order-mail";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";
process.env.VNPAY_TMN_CODE = "TESTTMN1";
process.env.VNPAY_HASH_SECRET = "TESTSECRETTESTSECRETTESTSECRET12";
process.env.VNPAY_URL = "https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html";
process.env.VNPAY_RETURN_URL = "http://localhost:3000/dat-hang-thanh-cong";
process.env.SHOP_EMAIL = "shop@test.vn";

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";

const { default: app } = await import("../src/app.js");
const { Category } = await import("../src/modules/categories/category.model.js");
const { Product } = await import("../src/modules/products/product.model.js");
const { Store } = await import("../src/modules/stores/store.model.js");
const { Order } = await import("../src/modules/orders/order.model.js");
const { sentMails } = await import("../src/config/mailer.js");
const vnpay = await import("../src/modules/orders/vnpay.js");

let dbOk = true;
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 1500 });
} catch {
  dbOk = false;
}

const P = "/api/v1";
const body = (over = {}) => ({
  items: [{ sku: "KIT1", qty: 2, price: 500000 }],
  customer: { name: "Khách <Test>", phone: "0901234567", email: "khach@test.vn" },
  method: "SHIP",
  province: "Đà Nẵng",
  address: "1 Bạch Đằng",
  payment: "COD",
  note: "Gọi trước khi giao",
  ...over,
});
const mailsOf = (code) => sentMails.filter((m) => m.subject.includes(`#${code}`));
/** Email gửi nền: chờ tới khi đủ số thư (tối đa ~2 giây). */
async function waitMails(code, n) {
  for (let i = 0; i < 40 && mailsOf(code).length < n; i++) await new Promise((r) => setTimeout(r, 50));
  return mailsOf(code);
}

function vnpReply(txnRef, amount, { code = "00", transNo = "15800001" } = {}) {
  const p = {
    vnp_Amount: String(amount * 100), vnp_BankCode: "NCB", vnp_OrderInfo: "Thanh toan don hang", vnp_PayDate: "20261216130500",
    vnp_ResponseCode: code, vnp_TmnCode: "TESTTMN1", vnp_TransactionNo: transNo, vnp_TransactionStatus: code, vnp_TxnRef: txnRef,
  };
  return { ...p, vnp_SecureHash: vnpay.signParams(p) };
}
const refOf = (payUrl) => new URL(payUrl).searchParams.get("vnp_TxnRef");

describe("email xác nhận đặt hàng (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  before(async () => {
    await mongoose.connection.db.dropDatabase();
    await Category.create({ slug: "hg", name: "HG" });
    await Product.create({ sku: "KIT1", slug: "kit-1", name: "Kit 1", brand: "Bandai", category: "hg", price: 500000, cost: 300000, stock: 50 });
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
  });

  test("COD: tạo đơn → email đặt hàng thành công cho khách + email đơn mới cho shop", async () => {
    const r = await request(app).post(`${P}/orders`).send(body());
    assert.equal(r.status, 201);
    const o = r.body.data;
    const mails = await waitMails(o.code, 2);
    const customer = mails.find((m) => m.to === "khach@test.vn");
    const shop = mails.find((m) => m.to === "shop@test.vn");
    assert.equal(mails.length, 2);
    assert.equal(customer.subject, `[LBX HOBBY] Đặt hàng thành công #${o.code}`);
    assert.match(customer.text, /Kit 1 \(KIT1\) × 2: 1\.000\.000₫/);
    assert.match(customer.text, /Thanh toán khi nhận hàng \(COD\)/);
    assert.match(customer.text, new RegExp(`Tổng cộng: ${o.total.toLocaleString("de-DE").replace(/\./g, "\\.")}₫`));
    assert.match(customer.text, /Giao tới: 1 Bạch Đằng, Đà Nẵng/);
    assert.equal(shop.subject, `[LBX HOBBY] Đơn hàng mới #${o.code} · ${o.total.toLocaleString("de-DE")}₫`);
    assert.match(shop.text, /Khách: Khách <Test> · 0901234567 · khach@test.vn/);
    assert.match(shop.text, /Ghi chú: Gọi trước khi giao/);
    // Không lộ trường nội bộ ra storefront
    assert.equal(o.confirmMailAt, undefined);
  });

  test("COD nhận tại cửa hàng: email ghi tên cửa hàng", async () => {
    const store = await Store.create({ name: "CN Đống Đa", province: "Hà Nội", address: "12 Láng Hạ" });
    const o = (await request(app).post(`${P}/orders`).send(body({ method: "PICKUP", storeId: String(store._id), province: undefined, address: undefined }))).body.data;
    const [m] = (await waitMails(o.code, 2)).filter((x) => x.to === "khach@test.vn");
    assert.match(m.text, /Nhận tại cửa hàng: CN Đống Đa · 12 Láng Hạ/);
  });

  test("VNPay: chưa trả thì chưa gửi; thất bại không gửi; thành công gửi đúng 1 lần dù IPN + trang trả về cùng báo", async () => {
    const r = (await request(app).post(`${P}/orders`).send(body({ payment: "VNPAY" }))).body.data;
    await new Promise((res) => setTimeout(res, 200));
    assert.equal(mailsOf(r.code).length, 0);

    const ref = refOf(r.paymentInfo.vnpay.payUrl);
    await request(app).get(`${P}/webhooks/vnpay/ipn`).query(vnpReply(ref, r.total, { code: "24", transNo: "15800009" }));
    await new Promise((res) => setTimeout(res, 200));
    assert.equal(mailsOf(r.code).length, 0);

    const ok = await request(app).get(`${P}/webhooks/vnpay/ipn`).query(vnpReply(ref, r.total));
    assert.equal(ok.body.RspCode, "00");
    await request(app).get(`${P}/orders/vnpay-return`).query(vnpReply(ref, r.total));
    const mails = await waitMails(r.code, 2);
    await new Promise((res) => setTimeout(res, 200));
    assert.equal(mailsOf(r.code).length, 2);
    const customer = mails.find((m) => m.to === "khach@test.vn");
    assert.match(customer.text, /VNPay · Đã thanh toán/);
    assert.match(customer.text, new RegExp(`Đã thanh toán ${r.total.toLocaleString("de-DE").replace(/\./g, "\\.")}₫`));
    assert.ok((await Order.findOne({ code: r.code }).select("+confirmMailAt")).confirmMailAt);
  });

  test("VietQR: không gửi email xác nhận", async () => {
    const o = (await request(app).post(`${P}/orders`).send(body({ payment: "VIETQR" }))).body.data;
    await new Promise((res) => setTimeout(res, 200));
    assert.equal(mailsOf(o.code).length, 0);
  });
});

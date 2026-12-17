// Test sau bán hàng: tra cứu đơn cho khách vãng lai (§6.5), trả phần còn lại đơn đặt cọc (§8.24),
// đổi trả sau khi giao (§6.7b, §8.23). DB riêng, xóa sạch mỗi lần chạy; không có MongoDB thì bỏ qua.
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-aftersales";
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
const { Staff } = await import("../src/modules/staff/staff.model.js");
const { Order } = await import("../src/modules/orders/order.model.js");
const { StockMove } = await import("../src/modules/inventory/stockMove.model.js");
const { PaymentTransaction } = await import("../src/modules/payments/paymentTransaction.model.js");
const vnpay = await import("../src/modules/orders/vnpay.js");

let dbOk = true;
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 1500 });
} catch {
  dbOk = false;
}

const api = request(app);
const P = "/api/v1";
const tok = {};
const staff = (who) => ({
  get: (p) => api.get(P + p).set("Authorization", `Bearer ${tok[who]}`),
  post: (p, b) => api.post(P + p).set("Authorization", `Bearer ${tok[who]}`).send(b),
});
const customer = { name: "Khách Test", phone: "0901234567", email: "guest@test.vn" };
const orderBody = (over = {}) => ({ items: [{ sku: "KIT1", qty: 2, price: 500000 }], customer, method: "SHIP", province: "Đà Nẵng", address: "1 Bạch Đằng", payment: "COD", ...over });

function vnpReply(txnRef, amount, transNo) {
  const p = {
    vnp_Amount: String(amount * 100), vnp_BankCode: "NCB", vnp_OrderInfo: "Thanh toan", vnp_PayDate: "20261208130500", vnp_ResponseCode: "00",
    vnp_TmnCode: "TESTTMN1", vnp_TransactionNo: transNo, vnp_TransactionStatus: "00", vnp_TxnRef: txnRef,
  };
  return { ...p, vnp_SecureHash: vnpay.signParams(p) };
}

/** Đơn COD giao xong: PENDING → PROCESSING → SHIPPING → DELIVERED (trừ kho). */
async function deliveredOrder(over) {
  const r = await api.post(`${P}/orders`).send(orderBody(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const { code, accessKey } = r.body.data;
  await staff("owner").post(`/admin/orders/${code}/status`, { ship: "PROCESSING" }).expect(200);
  await staff("owner").post(`/admin/orders/${code}/status`, { ship: "SHIPPING", track: "T1" }).expect(200);
  await staff("owner").post(`/admin/orders/${code}/status`, { ship: "DELIVERED" }).expect(200);
  await staff("owner").post(`/admin/orders/${code}/payment`, { paid: "PAID" }).expect(200); // đã thu COD
  return { code, key: accessKey };
}

describe("sau bán hàng (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  before(async () => {
    await mongoose.connection.db.dropDatabase();
    await Category.create({ slug: "hg", name: "HG" });
    await Product.create([
      { sku: "KIT1", slug: "kit-1", name: "Kit 1", brand: "Bandai", category: "hg", price: 500000, cost: 300000, stock: 50 },
      { sku: "PRE1", slug: "pre-1", name: "Pre 1", brand: "Bandai", category: "hg", price: 1000000, cost: 700000, stock: 0, isPreorder: true, deposit: 300000, releaseDate: "2027-01" },
    ]);
    for (const [email, role] of [["owner@t.vn", "owner"], ["kho@t.vn", "warehouse"]]) {
      const s = new Staff({ name: `NV ${role}`, email, role });
      await s.setPassword("admin123");
      await s.save();
      tok[role] = (await api.post(`${P}/admin/auth/login`).send({ email, password: "admin123" })).body.data.accessToken;
    }
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
  });

  test("tra cứu đơn: mã đơn + SĐT (mọi cách viết) hoặc email → khóa tra cứu dùng được như accessKey; sai → 404", async () => {
    const { code } = (await api.post(`${P}/orders`).send(orderBody())).body.data;
    for (const contact of ["0901234567", "+84 901 234 567", "84901234567", "GUEST@test.vn"]) {
      const r = await api.post(`${P}/orders/lookup`).send({ code: code.toLowerCase(), contact });
      assert.equal(r.status, 200, `${contact}: ${JSON.stringify(r.body)}`);
      assert.equal(r.body.data.code, code);
      assert.match(r.body.data.accessKey, /^lk\./);
      assert.equal(r.body.data.stockOut, undefined);
    }
    for (const body of [{ code, contact: "0909999999" }, { code, contact: "khac@test.vn" }, { code: "WEB999999", contact: "0901234567" }]) {
      const r = await api.post(`${P}/orders/lookup`).send(body);
      assert.equal(r.status, 404);
      assert.match(r.body.error.message, /Không tìm thấy đơn hàng khớp/);
    }
    assert.equal((await api.post(`${P}/orders/lookup`).send({ code: "abc", contact: "0901234567" })).status, 400);
    assert.equal((await api.post(`${P}/orders/lookup`).send({ contact: "0901234567" })).status, 400); // bắt buộc mã đơn

    const key = (await api.post(`${P}/orders/lookup`).send({ code, contact: "0901234567" })).body.data.accessKey;
    assert.equal((await api.get(`${P}/orders/${code}`).query({ key })).status, 200);
    assert.equal((await api.get(`${P}/orders/${code}`).query({ key: key.slice(0, -2) + "xx" })).status, 404); // sửa chữ ký
    const other = (await api.post(`${P}/orders`).send(orderBody())).body.data.code;
    assert.equal((await api.get(`${P}/orders/${other}`).query({ key })).status, 404); // khóa gắn với đúng 1 đơn
  });

  test("đơn đặt cọc: trả cọc qua VNPay → DEPOSITED, remaining; trả phần còn lại qua VNPay → PAID, giao dịch REMAINDER", async () => {
    const r = await api.post(`${P}/orders`).send(orderBody({ items: [{ sku: "PRE1", qty: 1, price: 1000000 }], payment: "VNPAY" }));
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const { code, accessKey: key, total, depositDue } = r.body.data;
    assert.equal(r.body.data.remaining, total);
    const ref1 = new URL(r.body.data.paymentInfo.vnpay.payUrl).searchParams.get("vnp_TxnRef");
    await api.get(`${P}/webhooks/vnpay/ipn`).query(vnpReply(ref1, depositDue, "5001")).expect(200);

    let o = (await api.get(`${P}/orders/${code}`).query({ key })).body.data;
    assert.equal(o.paid, "DEPOSITED");
    assert.equal(o.remaining, total - depositDue);

    const pay = await api.post(`${P}/orders/${code}/vnpay`).query({ key });
    assert.equal(pay.status, 200, JSON.stringify(pay.body));
    const url = new URL(pay.body.data.payUrl);
    assert.equal(url.searchParams.get("vnp_Amount"), String((total - depositDue) * 100));
    const ref2 = url.searchParams.get("vnp_TxnRef");
    // Trả nhầm bằng số tiền cọc → sai số tiền
    assert.equal((await api.get(`${P}/webhooks/vnpay/ipn`).query(vnpReply(ref2, depositDue, "5002"))).body.RspCode, "04");
    const ret = await api.get(`${P}/orders/vnpay-return`).query(vnpReply(ref2, total - depositDue, "5003"));
    assert.equal(ret.body.data.paid, true, JSON.stringify(ret.body));
    // IPN của cùng giao dịch tới sau → đã xác nhận
    assert.equal((await api.get(`${P}/webhooks/vnpay/ipn`).query(vnpReply(ref2, total - depositDue, "5003"))).body.RspCode, "02");

    o = (await api.get(`${P}/orders/${code}`).query({ key })).body.data;
    assert.deepEqual([o.paid, o.remaining], ["PAID", 0]);
    assert.ok(o.log.some((l) => /phần còn lại/.test(l.msg)));
    const kinds = (await PaymentTransaction.find({ orderCode: code, status: "SUCCESS" })).map((t) => t.kind).sort();
    assert.deepEqual(kinds, ["DEPOSIT", "REMAINDER"]);
    assert.equal((await api.post(`${P}/orders/${code}/vnpay`).query({ key })).status, 409); // đã trả đủ
  });

  test("đổi trả: chưa giao → 422; gửi yêu cầu → duyệt → nhận hàng (nhập kho) → hoàn tiền; quyền theo vai trò", async () => {
    const pending = (await api.post(`${P}/orders`).send(orderBody())).body.data;
    const early = await api.post(`${P}/orders/${pending.code}/returns`).query({ key: pending.accessKey }).send({ items: [{ sku: "KIT1", qty: 1 }], reason: "DEFECT", resolution: "REFUND" });
    assert.equal(early.body.error.code, "RETURN_NOT_ALLOWED");

    const { code, key } = await deliveredOrder();
    const stock0 = (await Product.findOne({ sku: "KIT1" })).stock;
    assert.equal((await api.get(`${P}/orders/${code}/returns`)).status, 404); // không có key
    const info = (await api.get(`${P}/orders/${code}/returns`).query({ key })).body.data;
    assert.equal(info.eligible, true);
    assert.deepEqual(info.returnable.map((x) => [x.sku, x.qty]), [["KIT1", 2]]);

    const send = (body) => api.post(`${P}/orders/${code}/returns`).query({ key }).send({ reason: "DEFECT", resolution: "REFUND", note: "Gãy khớp", ...body });
    const tooMany = await send({ items: [{ sku: "KIT1", qty: 3 }] });
    assert.deepEqual([tooMany.status, tooMany.body.error.details.items], [422, [{ sku: "KIT1", available: 2 }]]);
    const r1 = await send({ items: [{ sku: "KIT1", qty: 1 }] });
    assert.equal(r1.status, 201, JSON.stringify(r1.body));
    assert.equal(r1.body.data.status, "REQUESTED");
    assert.equal(r1.body.data.log, undefined);
    const rc = r1.body.data.code;
    assert.equal((await send({ items: [{ sku: "KIT1", qty: 1 }] })).status, 409); // đang có yêu cầu mở

    const notes = (await staff("owner").get("/admin/notifications")).body.data;
    assert.ok(notes.some((n) => n.kind === "return" && n.href === `/don-hang/${code}`));

    const to = (who, body) => staff(who).post(`/admin/returns/${rc}/status`, body);
    assert.equal((await to("warehouse", { status: "APPROVED" })).status, 403);
    assert.equal((await to("owner", { status: "REJECTED" })).body.error.details.fields.note, "Vui lòng nhập lý do từ chối.");
    assert.equal((await to("owner", { status: "COMPLETED" })).status, 409); // nhảy bước
    assert.equal((await to("owner", { status: "APPROVED", note: "Gửi về CN1" })).status, 200);
    assert.equal((await to("warehouse", { status: "RECEIVED" })).status, 200);
    assert.equal((await Product.findOne({ sku: "KIT1" })).stock, stock0 + 1);
    assert.ok(await StockMove.exists({ orderCode: code, type: "RETURN", note: new RegExp(rc) }));
    assert.equal((await to("owner", { status: "COMPLETED", refundAmount: 600000 })).status, 400);
    const done = await to("owner", { status: "COMPLETED" });
    assert.deepEqual([done.body.data.status, done.body.data.refundAmount], ["COMPLETED", 500000]);
    const refund = await PaymentTransaction.findOne({ orderCode: code, kind: "REFUND" });
    assert.deepEqual([refund.amountReceived, refund.status], [500000, "SUCCESS"]);
    const o = await Order.findOne({ code });
    assert.deepEqual([o.ship, o.paid], ["DELIVERED", "PAID"]); // đổi trả không đổi trạng thái đơn
    assert.ok(o.log.some((l) => l.msg.startsWith(`Khách yêu cầu đổi trả ${rc}`)));
    assert.ok(o.log.some((l) => l.msg.startsWith(`Đổi trả ${rc}: Hoàn tất`)));

    // Yêu cầu thứ hai: đổi hàng, hàng lỗi không nhập kho; hoàn tất thì xuất hàng thay thế
    const r2 = await send({ items: [{ sku: "KIT1", qty: 1 }], resolution: "EXCHANGE" });
    assert.equal(r2.status, 201, JSON.stringify(r2.body));
    const stock1 = (await Product.findOne({ sku: "KIT1" })).stock;
    for (const body of [{ status: "APPROVED" }, { status: "RECEIVED", restock: false }, { status: "COMPLETED" }]) {
      assert.equal((await staff("owner").post(`/admin/returns/${r2.body.data.code}/status`, body)).status, 200);
    }
    assert.equal((await Product.findOne({ sku: "KIT1" })).stock, stock1 - 1);
    const after = (await api.get(`${P}/orders/${code}/returns`).query({ key })).body.data;
    assert.equal(after.eligible, false);
    assert.equal(after.items.length, 2);

    const list = await staff("warehouse").get(`/admin/returns?orderCode=${code}`);
    assert.equal(list.body.data.length, 2);
    assert.equal(list.body.meta.counts.COMPLETED, 2);
    assert.ok(list.body.data[0].log.length >= 3);
  });

  test("đổi trả: quá hạn RETURN_WINDOW_DAYS ngày → 422; đơn cũ không có deliveredAt dùng nhật ký giao hàng", async () => {
    const { code, key } = await deliveredOrder();
    await Order.updateOne({ code }, { $unset: { deliveredAt: 1 }, $set: { "log.$[l].t": new Date(Date.now() - 40 * 86_400_000) } }, { arrayFilters: [{ "l.msg": "Đánh dấu đã giao" }] });
    const info = (await api.get(`${P}/orders/${code}/returns`).query({ key })).body.data;
    assert.equal(info.eligible, false);
    assert.match(info.reason, /quá hạn đổi trả 30 ngày/);
    const r = await api.post(`${P}/orders/${code}/returns`).query({ key }).send({ items: [{ sku: "KIT1", qty: 1 }], reason: "CHANGED_MIND", resolution: "REFUND" });
    assert.equal(r.body.error.code, "RETURN_NOT_ALLOWED");
  });
});

// Webhook SePay (API.md §6.7, §8.12) trên DB riêng: chữ ký, chống trùng, đúng số tiền, đơn đã hủy / đã trả, chạy song song,
// hết hạn thanh toán, đối soát API, tra cứu của admin. Đúng mã + đúng số tiền → đơn tự chuyển Đã thanh toán.
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-sepay";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";
process.env.SEPAY_WEBHOOK_SECRET = "sepay_test_secret";
process.env.VIETQR_ACCOUNT = "0123456789";
process.env.SEPAY_ACCOUNTS = "VA0001";

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";

const { default: app } = await import("../src/app.js");
const { env } = await import("../src/config/env.js");
const { Order } = await import("../src/modules/orders/order.model.js");
const { PaymentEvent } = await import("../src/modules/payments/payment.model.js");
const { AuditLog } = await import("../src/modules/audit/auditLog.model.js");
const { setPayment, toStorefront } = await import("../src/modules/orders/order.service.js");
const { expireUnpaidOrders, listEvents, getEvent } = await import("../src/modules/payments/payment.service.js");
const { reconcile, reconcileOrder } = await import("../src/modules/payments/payment.reconciliation.js");
const { PaymentSync } = await import("../src/modules/payments/payment.model.js");
const staff = { name: "Thu Hà" };

let dbOk = true;
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 1500 });
} catch {
  dbOk = false;
}

const SECRET = "sepay_test_secret";
let seq = 100;
/** Payload giống SePay gửi; override từng trường. */
const payload = (over = {}) => ({
  id: ++seq,
  gateway: "MBBank",
  transactionDate: "2026-12-03 10:15:00",
  accountNumber: "0123456789",
  subAccount: "",
  code: "WEB1",
  content: "WEB1 chuyen tien",
  transferType: "in",
  transferAmount: 500000,
  accumulated: 0,
  referenceCode: `FT2633${seq}`, // mỗi giao dịch thật có mã tham chiếu riêng
  description: "",
  ...over,
});
/** Gửi webhook đã ký đúng (hoặc theo opts để làm sai). */
function send(p, { secret = SECRET, ts = Math.floor(Date.now() / 1000), sig } = {}) {
  const body = JSON.stringify(p);
  const signature = sig ?? "sha256=" + crypto.createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
  return request(app).post("/api/v1/webhooks/sepay").set("Content-Type", "application/json").set("X-SePay-Timestamp", String(ts)).set("X-SePay-Signature", signature).send(body);
}
const makeOrder = (code, over = {}) =>
  Order.create({
    code,
    customer: { name: "Khách", phone: "0900000000", email: "k@t.vn" },
    method: "SHIP",
    payment: "VIETQR",
    items: [{ sku: "KIT1", name: "Kit", price: 500000, qty: 1 }],
    subtotal: 500000,
    total: 500000,
    ...over,
  });
const orderOf = (code) => Order.findOne({ code });

describe("webhook SePay (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  before(async () => {
    await mongoose.connection.db.dropDatabase();
    // dropDatabase xóa cả index; init() không tạo lại nên phải createIndexes (unique transactionId là chốt chống trùng)
    await Promise.all([Order.createIndexes(), PaymentEvent.createIndexes()]);
  });
  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
  });

  test("xác thực: sai chữ ký / sai secret / quá 5 phút / thiếu header → 401, không lưu gì; secret trống → từ chối tất cả", async () => {
    await makeOrder("WEB1");
    const p = payload();
    assert.equal((await send(p, { sig: "sha256=deadbeef" })).status, 401);
    assert.equal((await send(p, { secret: "secret-khac" })).status, 401);
    assert.equal((await send(p, { ts: Math.floor(Date.now() / 1000) - 301 })).status, 401);
    assert.equal((await request(app).post("/api/v1/webhooks/sepay").send(p)).status, 401);

    const saved = env.SEPAY_WEBHOOK_SECRET;
    env.SEPAY_WEBHOOK_SECRET = "";
    try {
      assert.equal((await send(p, { secret: "" })).status, 401); // ký bằng secret rỗng cũng không qua
    } finally {
      env.SEPAY_WEBHOOK_SECRET = saved;
    }
    assert.equal(await PaymentEvent.countDocuments(), 0);
    assert.equal((await orderOf("WEB1")).paid, "UNPAID");
  });

  test("đúng số tiền → khớp đơn (success: true) và đơn tự chuyển Đã thanh toán; gửi lại cùng id → cùng kết quả, chỉ 1 lần", async () => {
    const p = payload({ code: "web1" }); // so mã không phân biệt hoa thường
    const r = await send(p);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { success: true });
    for (let i = 0; i < 2; i++) assert.deepEqual((await send(p)).body, { success: true });

    const o = await orderOf("WEB1");
    assert.equal(o.paid, "PAID");
    assert.deepEqual([o.transfer.transactionId, o.transfer.amount, o.transfer.referenceCode], [String(p.id), 500000, p.referenceCode]);
    assert.equal(o.log.filter((l) => l.by === "Webhook").length, 1);
    assert.match(o.log.at(-1).msg, /tự động xác nhận đã thanh toán/);
    assert.equal(await AuditLog.countDocuments({ action: "Nhận chuyển khoản", by: "Webhook" }), 1);
    assert.equal(o.transfer.source, "webhook");
    const ev = await PaymentEvent.findOne({ transactionId: String(p.id) }).select("+raw");
    assert.deepEqual([ev.result, ev.orderCode, ev.amount, ev.referenceCode, ev.gateway], ["MATCHED", "WEB1", 500000, p.referenceCode, "MBBank"]);
    assert.equal(ev.transactionDate.toISOString(), "2026-12-03T03:15:00.000Z"); // giờ VN → UTC
    assert.equal(ev.raw.content, "WEB1 chuyen tien");
  });

  test("lần chuyển thứ 2 cho đơn đã trả → success: false, ghi lý do để hoàn tiền", async () => {
    const r = await send(payload({ code: "WEB1" }));
    assert.deepEqual(r.body, { success: false });
    const ev = await PaymentEvent.findOne().sort({ _id: -1 });
    assert.equal(ev.result, "IGNORED");
    assert.match(ev.reason, /đã thanh toán trước đó/);
    assert.ok((await orderOf("WEB1")).log.some((l) => l.msg.startsWith("Chuyển khoản không khớp")));
  });

  test("sai số tiền (thiếu / dư) → không khớp, success: false; gửi lại vẫn false; lần chuyển đúng thứ 2 khi đã có giao dịch khớp → false", async () => {
    await makeOrder("WEB2");
    const under = payload({ code: "WEB2", transferAmount: 499000 });
    assert.deepEqual((await send(under)).body, { success: false });
    assert.deepEqual((await send(payload({ code: "WEB2", transferAmount: 600000 }))).body, { success: false });
    assert.equal((await orderOf("WEB2")).paid, "UNPAID");
    assert.match((await PaymentEvent.findOne({ transactionId: String(under.id) })).reason, /Sai số tiền/);
    // Sau đó khách chuyển đúng → khớp; gửi lại giao dịch thiếu tiền vẫn là false (không đổi kết quả cũ)
    assert.deepEqual((await send(payload({ code: "WEB2", transferAmount: 500000 }))).body, { success: true });
    assert.deepEqual((await send(under)).body, { success: false });
    assert.equal((await orderOf("WEB2")).paid, "PAID");
    // Chuyển đúng lần nữa khi đơn đã thanh toán → không khớp, cần hoàn tiền
    const twice = payload({ code: "WEB2", transferAmount: 500000 });
    assert.deepEqual((await send(twice)).body, { success: false });
    assert.match((await PaymentEvent.findOne({ transactionId: String(twice.id) })).reason, /đã thanh toán trước đó/);
    assert.equal((await orderOf("WEB2")).paid, "PAID");
  });

  test("đơn đã hủy / đơn COD / không có mã / mã không tồn tại / tiền ra / tài khoản lạ → success: false", async () => {
    await makeOrder("WEB3", { ship: "CANCELLED" });
    await makeOrder("WEB4", { payment: "COD" });
    const cases = [
      [payload({ code: "WEB3" }), /Đơn đã hủy/],
      [payload({ code: "WEB4" }), /không chọn chuyển khoản/],
      [payload({ code: null }), /Không nhận diện được mã/],
      [payload({ code: "" }), /Không nhận diện được mã/],
      [payload({ code: "WEB999" }), /Không có đơn WEB999/],
      [payload({ code: "WEB5", transferType: "out" }), /Tiền ra/],
      [payload({ code: "WEB5", accountNumber: "9999999999" }), /không phải của shop/],
    ];
    await makeOrder("WEB5");
    for (const [p, reason] of cases) {
      assert.deepEqual((await send(p)).body, { success: false });
      assert.match((await PaymentEvent.findOne({ transactionId: String(p.id) })).reason, reason);
    }
    assert.equal((await orderOf("WEB3")).paid, "UNPAID");
    assert.equal((await orderOf("WEB5")).paid, "UNPAID");
    // Tiền vào VA được khai báo trong SEPAY_ACCOUNTS → hợp lệ
    assert.deepEqual((await send(payload({ code: "WEB5", accountNumber: "1111", subAccount: "VA0001" }))).body, { success: true });
  });

  test("song song: cùng id gửi 5 lần + 2 giao dịch khác nhau cho 1 đơn → đúng 1 lần khớp / thanh toán", async () => {
    await makeOrder("WEB6");
    const same = payload({ code: "WEB6" });
    const other = payload({ code: "WEB6" });
    const res = await Promise.all([...Array(5)].map(() => send(same)).concat(send(other)));
    const okCount = (await PaymentEvent.find({ orderCode: "WEB6", result: "MATCHED" })).length;
    assert.equal(okCount, 1);
    const o6 = await orderOf("WEB6");
    assert.equal(o6.log.filter((l) => l.msg.startsWith("SePay: nhận")).length, 1);
    assert.equal(o6.paid, "PAID");
    // Mọi lần gửi của cùng id trả cùng một kết quả
    const sameVerdicts = new Set(res.slice(0, 5).map((r) => r.body.success));
    assert.equal(sameVerdicts.size, 1);
    assert.equal(res.every((r) => r.status === 200), true);
  });

  test("sự kiện kẹt ở RECEIVED (lần trước dừng giữa chừng) → lần gửi lại xử lý tiếp", async () => {
    await makeOrder("WEB7");
    const p = payload({ code: "WEB7" });
    await PaymentEvent.create({ transactionId: String(p.id), result: "RECEIVED", amount: p.transferAmount });
    assert.deepEqual((await send(p)).body, { success: true });
    assert.equal((await orderOf("WEB7")).transfer.transactionId, String(p.id));

    // Dừng sau khi đã gắn vào đơn nhưng trước khi lưu kết quả → gửi lại vẫn là success: true (không bị coi là chuyển 2 lần)
    await makeOrder("WEB8");
    const q = payload({ code: "WEB8" });
    await send(q);
    await PaymentEvent.updateOne({ transactionId: String(q.id) }, { $set: { result: "RECEIVED" } });
    assert.deepEqual((await send(q)).body, { success: true });
  });

  test("đơn đã nhận chuyển khoản rồi bị hủy → hoàn tiền được; đơn chưa nhận tiền thì không", async () => {
    await makeOrder("WEB9");
    assert.deepEqual((await send(payload({ code: "WEB9" }))).body, { success: true });
    await Order.updateOne({ code: "WEB9" }, { $set: { ship: "CANCELLED" } });
    assert.equal((await setPayment("WEB9", "REFUNDED", staff)).paid, "REFUNDED");

    await makeOrder("WEB10", { ship: "CANCELLED" });
    await assert.rejects(setPayment("WEB10", "REFUNDED", staff), (e) => e.code === "INVALID_TRANSITION");
  });

  test("hết hạn: đơn VietQR quá hạn chưa có tiền bị hủy; đơn đã trả / COD / còn hạn không bị đụng; tiền về sau hạn → cần hoàn tiền", async () => {
    const old = new Date(Date.now() - (env.PAYMENT_EXPIRE_MIN + 1) * 60_000);
    const mk = async (code, over = {}) => {
      await makeOrder(code, over);
      await Order.collection.updateOne({ code }, { $set: { createdAt: old } }); // bỏ qua timestamps của mongoose
    };
    await mk("WEB20");
    await mk("WEB21", { paid: "PAID" });
    await mk("WEB22", { payment: "COD" });
    await makeOrder("WEB23"); // còn hạn
    const codes = await expireUnpaidOrders();
    assert.deepEqual(codes, ["WEB20"]);
    const o = await orderOf("WEB20");
    assert.deepEqual([o.ship, o.cancelReason], ["CANCELLED", "Hết hạn thanh toán"]);
    for (const c of ["WEB21", "WEB22", "WEB23"]) assert.notEqual((await orderOf(c)).ship, "CANCELLED");
    assert.deepEqual(await expireUnpaidOrders(), []); // chạy lại không đổi gì

    // Tiền về sau khi đã hết hạn: không thanh toán, ghi để hoàn tiền
    assert.deepEqual((await send(payload({ code: "WEB20" }))).body, { success: false });
    const ev = await PaymentEvent.findOne({ orderCode: "WEB20" });
    assert.match(ev.reason, /Đơn đã hủy/);
    assert.equal((await orderOf("WEB20")).paid, "UNPAID");

    // QR không còn hiển thị khi đơn quá hạn (kể cả trước khi job chạy)
    await mk("WEB24");
    assert.equal(toStorefront(await orderOf("WEB24")).paymentInfo, undefined);
    assert.ok(toStorefront(await orderOf("WEB23")).paymentInfo.vietqr.expiresAt);
  });

  test("đối soát API: giao dịch bị lỡ webhook được thanh toán đúng 1 lần; giao dịch webhook đã xử lý chỉ gắn apiId; chạy lại không trùng", async () => {
    await makeOrder("WEB30");
    await makeOrder("WEB31");
    const viaWebhook = payload({ code: "WEB31", transferAmount: 500000, referenceCode: "FT-RC-31", transactionDate: "2026-12-03 11:00:00" });
    assert.deepEqual((await send(viaWebhook)).body, { success: true });

    const row = (id, over) => ({ id, transaction_date: "2026-12-03 10:30:00", account_number: "0123456789", va: null, transfer_type: "in", amount_in: 500000, amount_out: 0, transaction_content: "x", reference_number: "FT-RC-30", code: "WEB30", bank_brand_name: "MBBank", ...over });
    const rows = [
      row("11111111-0000-0000-0000-000000000001"), // webhook bị lỡ
      row("11111111-0000-0000-0000-000000000002", { code: "WEB31", reference_number: "FT-RC-31", transaction_date: "2026-12-03 11:00:00" }), // webhook đã xử lý
      row("11111111-0000-0000-0000-000000000003", { code: null, reference_number: "FT-RC-X" }), // không mã
      row("11111111-0000-0000-0000-000000000004", { transfer_type: "out", amount_in: 0, amount_out: 5 }),
    ];
    let calls = 0;
    const fetchImpl = async (url, init) => {
      calls++;
      assert.match(init.headers.Authorization, /^Bearer tok_test$/);
      assert.match(String(url), /transaction_date_sort=asc/);
      return { ok: true, status: 200, json: async () => ({ status: "success", data: rows, meta: { pagination: { has_more: false } } }) };
    };
    env.SEPAY_API_TOKEN = "tok_test";
    try {
      const r1 = await reconcile({ fetchImpl });
      assert.deepEqual(r1, { fetched: 4, matched: 1, ignored: 1, known: 2 });
      const o = await orderOf("WEB30");
      assert.deepEqual([o.paid, o.transfer.source], ["PAID", "reconciliation"]);
      assert.equal((await PaymentSync.findOne()).sinceId, rows.at(-1).id);

      // Chạy lại cùng dữ liệu: không thêm sự kiện, không thanh toán lại
      const before = await PaymentEvent.countDocuments();
      const r2 = await reconcile({ fetchImpl });
      assert.equal(r2.matched, 0);
      assert.equal(await PaymentEvent.countDocuments(), before);
      assert.equal((await orderOf("WEB30")).log.filter((l) => l.msg.startsWith("SePay: nhận")).length, 1);

      // Webhook tới SAU đối soát cho cùng khoản (id khác, cùng mã tham chiếu + số tiền) → vẫn success: true, không tính là trả 2 lần
      assert.deepEqual((await send(payload({ code: "WEB30", referenceCode: "FT-RC-30", transactionDate: "2026-12-03 10:30:00" }))).body, { success: true });
      assert.equal((await orderOf("WEB30")).log.filter((l) => l.msg.startsWith("SePay: nhận")).length, 1);

      // Một đơn theo yêu cầu; token API lỗi → ném lỗi, không đổi dữ liệu
      await makeOrder("WEB32");
      const one = await reconcileOrder("WEB32", { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ data: [row("11111111-0000-0000-0000-000000000009", { code: "WEB32", reference_number: "FT-RC-32" }), row("11111111-0000-0000-0000-000000000010", { code: "WEB99" })], meta: {} }) }) });
      assert.deepEqual([one.fetched, one.matched], [1, 1]);
      await assert.rejects(reconcile({ fetchImpl: async () => ({ ok: false, status: 401 }) }), /HTTP 401/);
    } finally {
      env.SEPAY_API_TOKEN = "";
    }
    assert.equal((await reconcile({ fetchImpl })).skipped, "Chưa cấu hình SEPAY_API_TOKEN");
  });

  test("admin tra cứu (HTTP): cần đăng nhập, kho bị chặn, owner thấy payload gốc, manager không đối soát khi chưa có token", async () => {
    const { Staff } = await import("../src/modules/staff/staff.model.js");
    const login = async (email, role) => {
      const st = new Staff({ name: role, email, role });
      await st.setPassword("admin123");
      await st.save();
      return (await request(app).post("/api/v1/admin/auth/login").send({ email, password: "admin123" })).body.data.accessToken;
    };
    const owner = await login("owner@pay.vn", "owner");
    const kho = await login("kho@pay.vn", "warehouse");
    const get = (path, t) => request(app).get(`/api/v1/admin/payments${path}`).set(...(t ? ["Authorization", `Bearer ${t}`] : ["X-None", "1"]));

    assert.equal((await get("")).status, 401);
    assert.equal((await get("", kho)).status, 403);

    const list = await get("?q=WEB30&result=MATCHED", owner);
    assert.equal(list.status, 200);
    assert.ok(list.body.data.length >= 1 && list.body.data.every((e) => e.orderCode === "WEB30"));
    assert.equal(list.body.meta.reconciliation, false);
    assert.equal(JSON.stringify(list.body).includes("raw"), false);
    const one = await get(`/${list.body.data[0].transactionId}`, owner);
    assert.equal(one.status, 200);
    assert.equal(one.body.data.order.code, "WEB30");
    assert.ok(one.body.data.raw);
    assert.equal((await get("/khong-co", owner)).status, 404);

    const rec = await request(app).post("/api/v1/admin/payments/reconcile").set("Authorization", `Bearer ${owner}`).send({});
    assert.equal(rec.status, 503); // chưa có SEPAY_API_TOKEN
  });

  test("tầng service tra cứu: danh sách + bộ đếm + chi tiết", async () => {
    const { items, total, counts } = await listEvents({ page: 1, limit: 50, result: "IGNORED" });
    assert.ok(total > 0 && items.every((e) => e.result === "IGNORED"));
    assert.ok(counts.MATCHED > 0);
    assert.ok(items.every((e) => !e.accountNumber || e.accountNumber.startsWith("••••")));
    assert.equal((await listEvents({ page: 1, limit: 50, q: "WEB30" })).items.every((e) => e.orderCode === "WEB30"), true);
    const matched = await PaymentEvent.findOne({ orderCode: "WEB30", result: "MATCHED" });
    const d = await getEvent(matched.transactionId, { withRaw: true });
    assert.equal(d.order.paid, "PAID");
    assert.ok(d.raw);
    assert.equal((await getEvent(matched.transactionId, { withRaw: false })).raw, undefined);
    await assert.rejects(getEvent("khong-co", { withRaw: false }), (e) => e.code === "NOT_FOUND");
  });

  test("payload hỏng (sau khi chữ ký đúng) → 400", async () => {
    assert.equal((await send({ id: "abc", transferType: "in" })).status, 400);
  });
});

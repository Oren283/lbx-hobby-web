// Test tích hợp checkout + đơn hàng trên DB riêng "lbx-hobby-test" (bị xóa sạch mỗi lần chạy).
// Không kết nối được MongoDB thì bỏ qua cả file.
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";
process.env.SEPAY_WEBHOOK_SECRET = "whsec_test";
process.env.VIETQR_ACCOUNT = "0123456789";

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
const { Promo } = await import("../src/modules/promos/promo.model.js");
const { shippingFee } = await import("../src/modules/orders/pricing.service.js");

let dbOk = true;
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 1500 });
} catch {
  dbOk = false;
}

const api = request(app);
const P = "/api/v1";
const tokens = {};
let storeId;

async function staffToken(email) {
  const r = await api.post(`${P}/admin/auth/login`).send({ email, password: "admin123" });
  return r.body.data.accessToken;
}

const orderBody = (over = {}) => ({
  items: [{ sku: "KIT1", qty: 2, price: 500000 }],
  customer: { name: "Khách Test", phone: "0901234567", email: "guest@test.vn" },
  method: "SHIP",
  province: "Đà Nẵng",
  address: "1 Bạch Đằng",
  payment: "VIETQR",
  ...over,
});

test("shippingFee: pickup 0, Hà Nội/HCM nội thành, tỉnh khác ngoại thành", () => {
  assert.equal(shippingFee("PICKUP", "Hà Nội"), 0);
  assert.equal(shippingFee("SHIP", "TP Hồ Chí Minh"), 29000);
  assert.equal(shippingFee("SHIP", "ha noi"), 29000);
  assert.equal(shippingFee("SHIP", "Đà Nẵng"), 39000);
});

describe("đơn hàng (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  before(async () => {
    await mongoose.connection.db.dropDatabase();
    await Category.create({ slug: "hg", name: "HG" });
    await Product.create([
      { sku: "KIT1", slug: "kit-1", name: "Kit 1", brand: "Bandai", category: "hg", price: 500000, cost: 300000, stock: 5 },
      { sku: "KIT2", slug: "kit-2", name: "Kit 2", brand: "Bandai", category: "hg", price: 100000, cost: 50000, stock: 1 },
    ]);
    for (const [email, role] of [["owner@t.vn", "owner"], ["kho@t.vn", "warehouse"]]) {
      const s = new Staff({ name: role, email, role });
      await s.setPassword("admin123");
      await s.save();
    }
    storeId = String((await Store.create({ name: "CN1", province: "Hà Nội", address: "x" }))._id);
    await Promo.create([
      { code: "GIAM10", type: "PERCENT", value: 10, minOrder: 0, limit: 1, expiresAt: new Date(Date.now() + 864e5) },
      { code: "CU", type: "AMOUNT", value: 1, expiresAt: new Date("2020-01-01") },
    ]);
    tokens.owner = await staffToken("owner@t.vn");
    tokens.kho = await staffToken("kho@t.vn");
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
  });

  test("quote: tính phí ship + giảm giá", async () => {
    const r = await api.post(`${P}/checkout/quote`).send({ items: [{ sku: "KIT1", qty: 1 }], province: "Hà Nội", promoCode: "giam10" });
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.data.subtotal, r.body.data.discount, r.body.data.fee, r.body.data.total], [500000, 50000, 29000, 479000]);
  });

  test("quote: mã hết hạn / không tồn tại / vượt tồn", async () => {
    const q = (body) => api.post(`${P}/checkout/quote`).send({ items: [{ sku: "KIT1", qty: 1 }], ...body });
    assert.equal((await q({ promoCode: "CU" })).body.error.code, "PROMO_EXPIRED");
    assert.equal((await q({ promoCode: "KHONGCO" })).body.error.code, "PROMO_NOT_FOUND");
    const r = await api.post(`${P}/checkout/quote`).send({ items: [{ sku: "KIT1", qty: 9 }] });
    assert.equal(r.status, 422);
    assert.deepEqual(r.body.error.details.items, [{ sku: "KIT1", available: 5 }]);
  });

  test("đặt hàng: giá đổi → PRICE_CHANGED", async () => {
    const r = await api.post(`${P}/orders`).send(orderBody({ items: [{ sku: "KIT1", qty: 1, price: 1 }] }));
    assert.equal(r.body.error.code, "PRICE_CHANGED");
  });

  test("vòng đời đơn: đặt → giữ hàng → webhook → xác nhận → giao → hủy hoàn kho → hoàn tiền", async () => {
    const created = await api.post(`${P}/orders`).send(orderBody({ promoCode: "GIAM10" }));
    assert.equal(created.status, 201);
    const { code, accessKey, total } = created.body.data;
    assert.equal(code, "WEB1");
    assert.equal(total, 1000000 - 100000 + 39000);
    assert.ok(created.body.data.paymentInfo.vietqr.qrUrl.startsWith("https://vietqr.app/img?"));
    assert.ok(created.body.data.paymentInfo.vietqr.qrUrl.includes(`des=${code}`) && created.body.data.paymentInfo.vietqr.qrUrl.includes(`amount=${total}`));
    assert.equal(created.body.data.stockOut, undefined);

    // Mã GIAM10 chỉ có 1 lượt
    const again = await api.post(`${P}/checkout/quote`).send({ items: [{ sku: "KIT1", qty: 1 }], promoCode: "GIAM10" });
    assert.equal(again.body.error.code, "PROMO_EXHAUSTED");

    // Hàng đang giữ: available = 5 − 2
    const pub = await api.get(`${P}/products?skus=KIT1`);
    assert.equal(pub.body.data[0].available, 3);

    // Xem đơn: cần key
    assert.equal((await api.get(`${P}/orders/${code}`)).status, 404);
    assert.equal((await api.get(`${P}/orders/${code}?key=${accessKey}`)).status, 200);

    // Webhook SePay: sai chữ ký → 401; đúng → khớp đơn (success: true) và đơn tự chuyển Đã thanh toán; lặp → cùng kết quả, không ghi thêm
    const body = JSON.stringify({ id: 9001, gateway: "MBBank", transactionDate: "2026-12-03 10:00:00", accountNumber: "0123456789", subAccount: "", code, content: `${code} ck`, transferType: "in", transferAmount: total, referenceCode: "FT1" });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = "sha256=" + crypto.createHmac("sha256", "whsec_test").update(`${ts}.${body}`).digest("hex");
    const hook = (s) => api.post(`${P}/webhooks/sepay`).set("Content-Type", "application/json").set("X-SePay-Timestamp", ts).set("X-SePay-Signature", s).send(body);
    assert.equal((await hook("sha256=00")).status, 401);
    assert.deepEqual((await hook(sig)).body, { success: true });
    assert.deepEqual((await hook(sig)).body, { success: true });
    const waiting = await api.get(`${P}/orders/${code}?key=${accessKey}`);
    assert.equal(waiting.body.data.paid, "PAID");
    assert.equal(waiting.body.data.paymentInfo, undefined); // đã trả thì không còn QR
    assert.equal(waiting.body.data.transfer, undefined); // chỉ admin thấy giao dịch
    assert.equal(waiting.body.data.log.filter((l) => l.by === "Webhook").length, 1);

    const admin = (path, b, who = "owner") => api.post(`${P}/admin/orders/${code}${path}`).set("Authorization", `Bearer ${tokens[who]}`).send(b);

    // Admin thấy giao dịch SePay đã thanh toán đơn; xác nhận thủ công lần nữa bị từ chối
    const detail = await api.get(`${P}/admin/orders/${code}`).set("Authorization", `Bearer ${tokens.owner}`);
    assert.deepEqual([detail.body.data.transfer.transactionId, detail.body.data.transfer.amount], ["9001", total]);
    assert.equal(detail.body.data.paid, "PAID");
    assert.ok(detail.body.data.log.some((l) => l.msg.includes("tự động xác nhận đã thanh toán")));
    assert.equal((await admin("/payment", { paid: "PAID" })).body.error.code, "INVALID_TRANSITION");

    // Kho không được xác nhận đơn mới; không nhảy bước
    assert.equal((await admin("/status", { ship: "PROCESSING" }, "kho")).status, 403);
    assert.equal((await admin("/status", { ship: "DELIVERED" })).body.error.code, "INVALID_TRANSITION");
    assert.equal((await admin("/status", { ship: "PROCESSING" })).body.data.ship, "PROCESSING");

    // Giao: cần mã vận đơn; trừ kho đúng 1 lần
    assert.equal((await admin("/status", { ship: "SHIPPING" }, "kho")).body.error.code, "TRACKING_REQUIRED");
    const shipped = await admin("/status", { ship: "SHIPPING", track: "VD1" }, "kho");
    assert.equal(shipped.body.data.stockOut, true);
    assert.equal(shipped.body.data.carrier, "GHN");
    let p = await Product.findOne({ sku: "KIT1" });
    assert.deepEqual([p.stock, p.sold], [3, 2]);

    // Chưa hủy thì không hoàn tiền được
    assert.equal((await admin("/payment", { paid: "REFUNDED" })).body.error.code, "INVALID_TRANSITION");
    // Kho không được hủy
    assert.equal((await admin("/cancel", {}, "kho")).status, 403);

    const cancelled = await admin("/cancel", { reason: "Bom hàng" });
    assert.equal(cancelled.body.data.ship, "CANCELLED");
    p = await Product.findOne({ sku: "KIT1" });
    assert.deepEqual([p.stock, p.sold], [5, 0]);

    assert.equal((await admin("/payment", { paid: "REFUNDED" })).body.data.paid, "REFUNDED");
    assert.equal((await admin("/notes", { note: "Đã hoàn" })).body.data.log.at(-1).msg, "Ghi chú: Đã hoàn");

    const list = await api.get(`${P}/admin/orders`).set("Authorization", `Bearer ${tokens.owner}`);
    assert.equal(list.body.meta.counts.CANCELLED, 1);
  });

  test("nhận tại cửa hàng: cần storeId, phí 0, PROCESSING → DELIVERED", async () => {
    assert.equal((await api.post(`${P}/orders`).send(orderBody({ method: "PICKUP", items: [{ sku: "KIT2", qty: 1 }] }))).status, 400);
    const r = await api.post(`${P}/orders`).send(orderBody({ method: "PICKUP", storeId, payment: "COD", items: [{ sku: "KIT2", qty: 1 }] }));
    assert.equal(r.body.data.fee, 0);
    const code = r.body.data.code;
    const s = (ship) => api.post(`${P}/admin/orders/${code}/status`).set("Authorization", `Bearer ${tokens.owner}`).send({ ship });
    await s("PROCESSING");
    const done = await s("DELIVERED");
    assert.equal(done.body.data.log.at(-1).msg, "Khách đã nhận hàng");
    assert.equal((await Product.findOne({ sku: "KIT2" })).stock, 0);
  });
});

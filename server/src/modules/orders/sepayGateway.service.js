// Cổng thanh toán SePay (API.md §6.8, §8.13): form thanh toán ký ở server + IPN.
// Tài liệu: https://developer.sepay.vn/vi/cong-thanh-toan/API/don-hang/form-thanh-toan , /vi/cong-thanh-toan/IPN
// Khác với webhook biến động số dư (sepay.service.js): ở đây IPN đúng số tiền thì đơn tự chuyển sang Đã thanh toán.
import crypto from "node:crypto";
import { z } from "zod";
import { SePayPgClient } from "sepay-pg-node";
import { Order } from "./order.model.js";
import { PaymentEvent } from "../payments/payment.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { env } from "../../config/env.js";
import { vnd } from "../../utils/format.js";

export const gatewayEnabled = () => Boolean(env.SEPAY_PG_MERCHANT_ID && env.SEPAY_PG_SECRET_KEY && env.SEPAY_PG_IPN_SECRET);

/**
 * URL + các trường hidden để trình duyệt POST sang trang thanh toán SePay.
 * SDK ký theo ĐÚNG thứ tự key của object truyền vào → giữ thứ tự như tài liệu "Xác thực chữ ký", không sắp xếp lại.
 */
export function buildCheckout(order, channel) {
  const client = new SePayPgClient({ env: env.SEPAY_PG_ENV, merchant_id: env.SEPAY_PG_MERCHANT_ID, secret_key: env.SEPAY_PG_SECRET_KEY });
  const back = (result) => `${env.STOREFRONT_URL.replace(/\/$/, "")}/dat-hang-thanh-cong/${order.code}?sepay=${result}`;
  const fields = client.checkout.initOneTimePaymentFields({
    order_amount: order.total,
    merchant: env.SEPAY_PG_MERCHANT_ID,
    currency: "VND",
    operation: "PURCHASE",
    order_description: `Thanh toan don hang ${order.code}`,
    order_invoice_number: order.code,
    payment_method: channel,
    success_url: back("success"),
    error_url: back("error"),
    cancel_url: back("cancel"),
  });
  return { action: client.checkout.initCheckoutUrl(), fields };
}

/** Header X-Secret-Key (auth type SECRET_KEY). Secret trống → từ chối mọi request. */
export function verifyIpnSecret(header) {
  if (!env.SEPAY_PG_IPN_SECRET || !header) return false;
  const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();
  return crypto.timingSafeEqual(hash(header), hash(env.SEPAY_PG_IPN_SECRET));
}

export const ipnPayload = z.object({
  notification_type: z.string().min(1),
  order: z.object({
    order_invoice_number: z.string().min(1),
    order_status: z.string(),
    order_amount: z.coerce.number(), // "50000.00"
    order_currency: z.string(),
  }),
  transaction: z.object({
    id: z.string().min(1),
    transaction_id: z.string().nullish(),
    transaction_type: z.string().nullish(),
    transaction_status: z.string(),
    transaction_amount: z.coerce.number(),
  }),
});

/**
 * Xử lý một IPN. Idempotent theo notification_type + transaction.id.
 * Lưu sự kiện trước (RECEIVED), đổi trạng thái đơn bằng MỘT lệnh update có điều kiện, rồi ghi kết quả.
 */
export async function handleIpn(p, raw) {
  const transactionId = `pg:${p.notification_type}:${p.transaction.id}`;
  const code = p.order.order_invoice_number.toUpperCase();
  let event;
  try {
    event = await PaymentEvent.create({
      provider: "sepay-pg",
      transactionId,
      result: "RECEIVED",
      orderCode: code,
      amount: p.transaction.transaction_amount,
      transferType: "in", // để giao dịch không khớp hiện ở chuông admin
      referenceCode: p.transaction.transaction_id ?? undefined,
      raw,
    });
  } catch (err) {
    if (err.code !== 11000) throw err; // DB lỗi → 5xx, SePay gửi lại
    event = await PaymentEvent.findOne({ transactionId });
    if (!event) throw err;
    if (event.result !== "RECEIVED") return { duplicate: true, event };
  }

  const { result, reason, order } = await settle(p, code, transactionId);
  const saved = await PaymentEvent.findOneAndUpdate({ _id: event._id, result: "RECEIVED" }, { $set: { result, reason } }, { returnDocument: "after" });
  return { event: saved ?? (await PaymentEvent.findById(event._id)), order: saved && result === "MATCHED" ? order : undefined };
}

async function settle(p, code, transactionId) {
  const { order: o, transaction: t } = p;
  const amount = t.transaction_amount;
  const paidNotice =
    p.notification_type === "ORDER_PAID" &&
    o.order_status === "CAPTURED" &&
    o.order_currency === "VND" &&
    t.transaction_status === "APPROVED" &&
    (!t.transaction_type || t.transaction_type === "PAYMENT");

  if (paidNotice && o.order_amount === amount) {
    const matched = await Order.findOneAndUpdate(
      { code, payment: "SEPAY", paid: "UNPAID", ship: { $ne: "CANCELLED" }, total: amount },
      {
        $set: { paid: "PAID", transfer: { transactionId, amount, referenceCode: t.transaction_id ?? undefined, at: new Date() } },
        $push: { log: { t: new Date(), msg: `Cổng thanh toán SePay: đã thu ${vnd(amount)}₫`, by: "Webhook" } },
        $inc: { __v: 1 }, // để admin đang mở đơn không ghi đè
      },
      { returnDocument: "after" },
    );
    if (matched) return { result: "MATCHED", order: matched };
  }

  const order = await Order.findOne({ code });
  if (!order) return { result: "IGNORED", reason: `Không có đơn ${code}` };
  // Chính giao dịch này đã ghi vào đơn ở lần trước (dừng trước khi kịp lưu kết quả)
  if (order.transfer?.transactionId === transactionId) return { result: "MATCHED", order };

  let reason;
  if (!paidNotice) reason = `SePay báo ${p.notification_type} (${t.transaction_status}), cần kiểm tra trên my.sepay.vn`;
  else if (order.payment !== "SEPAY") reason = "Đơn không chọn cổng thanh toán, cần hoàn tiền";
  else if (order.ship === "CANCELLED") reason = "Đơn đã hủy, cần hoàn tiền";
  else if (order.paid !== "UNPAID") reason = "Đơn đã thanh toán trước đó, cần hoàn tiền lần này";
  else reason = `Sai số tiền: nhận ${vnd(amount)}₫, đơn ${vnd(order.total)}₫`;
  await Order.updateOne({ _id: order._id }, { $push: { log: { t: new Date(), msg: `Cổng thanh toán SePay: ${reason}.`, by: "Webhook" } }, $inc: { __v: 1 } });
  return { result: "IGNORED", reason };
}

export function assertGatewayEnabled() {
  if (!gatewayEnabled()) {
    throw new ApiError("VALIDATION_ERROR", "Cổng thanh toán SePay chưa được cấu hình.", { fields: { payment: "Vui lòng chọn phương thức khác." } });
  }
}

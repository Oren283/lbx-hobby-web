// Payment Webhook: nhận chuyển khoản VietQR từ SePay, đối chiếu và thanh toán đơn (API.md §6.7, §8.12).
// Đối soát chủ động (payment.reconciliation.js) dùng lại đúng handleSepayTransaction → cùng một đường chuyển trạng thái.
// Tài liệu: https://developer.sepay.vn/vi/sepay-webhooks/tich-hop-webhook , /vi/sepay-webhooks/xac-thuc#hmac-sha256
//
// Luật của shop:
// - Chỉ SePay (đã xác thực chữ ký / token API) mới làm đơn thành "Đã thanh toán": không bao giờ tin trình duyệt hay việc khách quét QR.
// - Chỉ một lần chuyển ĐÚNG bằng tổng đơn mới thanh toán đơn (một lệnh update có điều kiện: đúng mã, đúng số tiền, chưa hủy, chưa trả).
//   Thiếu / dư → ghi lại (IGNORED) để nhân viên xem và hoàn tiền.
// - Tiền vào đơn đã hủy, đã thanh toán hoặc đã có giao dịch khớp → ghi lại để hoàn tiền, không giao hàng.
// - Tìm đơn theo `code` mà SePay trích từ nội dung (cấu trúc mã thanh toán "WEB" + số), không tự đoán từ nội dung, không khớp theo số tiền.
import crypto from "node:crypto";
import { z } from "zod";
import { Order } from "../orders/order.model.js";
import { PaymentEvent } from "./payment.model.js";
import { env } from "../../config/env.js";
import { vnd } from "../../utils/format.js";

/** Lệch giờ tối đa của X-SePay-Timestamp (chống gửi lại request cũ). */
export const MAX_SKEW_SEC = 300;

/**
 * HMAC-SHA256 trên `{timestamp}.{raw body}`, header `X-SePay-Signature: sha256=<hex>`.
 * Secret trống → từ chối mọi request (không bao giờ bỏ qua xác thực).
 */
export function verifySepaySignature(rawBody, signature, timestamp, now = Date.now()) {
  const secret = env.SEPAY_WEBHOOK_SECRET;
  if (!secret || !rawBody || !signature || !timestamp) return false;
  const ts = Number(timestamp);
  if (!Number.isInteger(ts) || Math.abs(now / 1000 - ts) > MAX_SKEW_SEC) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature).trim().toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Payload SePay. Trường tùy chọn có thể null / "" / 0 → coi như không có. */
const empty = (v) => (v === null || v === undefined || v === "" ? undefined : v);
export const sepayPayload = z.object({
  id: z.coerce.number().int().positive(),
  gateway: z.string().nullish().transform(empty),
  transactionDate: z.string().nullish().transform(empty),
  accountNumber: z.string().nullish().transform(empty),
  subAccount: z.string().nullish().transform(empty),
  code: z.string().nullish().transform(empty),
  content: z.string().nullish(),
  transferType: z.enum(["in", "out"]),
  transferAmount: z.coerce.number().int().nonnegative(),
  referenceCode: z.string().nullish().transform(empty),
});

/** "2024-07-02 11:08:33" giờ Việt Nam (không có múi giờ) → Date. */
export function vnDate(s) {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(s ?? "");
  const d = m ? new Date(`${m[1]}T${m[2]}+07:00`) : null;
  return d && !Number.isNaN(d.getTime()) ? d : undefined;
}

/** Tài khoản nhận tiền của shop (số TK chính hoặc VA). Giao dịch vào tài khoản khác không thanh toán đơn. */
const shopAccounts = () => new Set([env.VIETQR_ACCOUNT, ...env.SEPAY_ACCOUNTS.split(",")].map((s) => s.trim()).filter(Boolean));

/**
 * Xử lý một giao dịch. Idempotent theo payload.id:
 * 1. Lưu sự kiện (RECEIVED) bằng insert unique, trùng id → trả lại kết quả đã lưu lần đầu.
 * 2. Tìm đơn theo code, ghi order.transfer bằng một lệnh update có điều kiện (đúng số tiền, chưa hủy, chưa trả, chưa có giao dịch khớp).
 * 3. Lưu kết quả lên sự kiện.
 * @returns {Promise<{ success: boolean, duplicate?: true, order?: object, event: object }>}
 */
export async function handleSepayTransaction(p, raw, { source = "webhook", apiId } = {}) {
  const transactionId = String(p.id);
  const base = {
    provider: "sepay",
    source,
    ...(apiId && { apiId }),
    transactionId,
    amount: p.transferAmount,
    transferType: p.transferType,
    gateway: p.gateway,
    accountNumber: p.accountNumber,
    referenceCode: p.referenceCode,
    transactionDate: vnDate(p.transactionDate),
    orderCode: p.code?.toUpperCase(),
    raw,
  };

  let event;
  try {
    event = await PaymentEvent.create({ ...base, result: "RECEIVED" });
  } catch (err) {
    if (err.code !== 11000) throw err; // DB lỗi → 5xx, SePay gửi lại
    event = await PaymentEvent.findOne({ transactionId });
    // Đã có kết quả → trả y nguyên (gửi lại / replay không bao giờ đổi Thành công ↔ Thất bại)
    if (event && event.result !== "RECEIVED") return { success: event.result === "MATCHED", duplicate: true, event };
    if (!event) throw err;
    // Còn RECEIVED: lần trước dừng giữa chừng → xử lý tiếp bên dưới (bước 2 có điều kiện nên không trả 2 lần)
  }

  const { result, reason, order } = await settle(p, base.orderCode, source);
  // Chỉ ghi kết quả nếu chưa có (lần xử lý song song khác có thể đã ghi trước)
  const saved = await PaymentEvent.findOneAndUpdate(
    { _id: event._id, result: "RECEIVED" },
    { $set: { result, reason, orderCode: order?.code ?? base.orderCode } },
    { returnDocument: "after" },
  );
  const final = saved ?? (await PaymentEvent.findById(event._id));
  return { success: final.result === "MATCHED", order: final.result === "MATCHED" ? order : undefined, event: final };
}

/** Bước 2: quyết định giao dịch có khớp đơn không; khớp thì đơn chuyển UNPAID → PAID trong cùng một lệnh. */
async function settle(p, code, source) {
  const ignore = (reason, order) => ({ result: "IGNORED", reason, order });
  if (p.transferType !== "in") return ignore("Tiền ra, không phải thanh toán");
  if (!code) return ignore("Không nhận diện được mã đơn trong nội dung chuyển khoản");
  const accounts = shopAccounts();
  if (accounts.size && ![p.accountNumber, p.subAccount].some((a) => a && accounts.has(a))) return ignore("Tiền vào tài khoản không phải của shop");

  // Một lệnh duy nhất: chỉ đơn VietQR chưa trả, chưa hủy, ĐÚNG số tiền, chưa có giao dịch khớp mới nhận giao dịch này.
  // Webhook gửi lại, đối soát chạy cùng lúc, khách chuyển 2 lần… đều đi qua đây → chỉ một lần thắng.
  const matched = await Order.findOneAndUpdate(
    { code, payment: "VIETQR", paid: "UNPAID", ship: { $ne: "CANCELLED" }, total: p.transferAmount, transfer: { $exists: false } },
    {
      $set: { paid: "PAID", transfer: { transactionId: String(p.id), amount: p.transferAmount, referenceCode: p.referenceCode, at: new Date(), transactionDate: vnDate(p.transactionDate), source } },
      $push: { log: { t: new Date(), msg: `SePay: nhận ${vnd(p.transferAmount)}₫ (SePay #${p.id}), tự động xác nhận đã thanh toán`, by: source === "webhook" ? "Webhook" : "Đối soát" } },
      $inc: { __v: 1 }, // để thao tác của admin đang mở đơn (optimisticConcurrency) không ghi đè
    },
    { returnDocument: "after" },
  );
  if (matched) return { result: "MATCHED", order: matched };

  // Không khớp → tìm lý do để nhân viên xử lý (hoàn tiền)
  const order = await Order.findOne({ code });
  if (!order) return ignore(`Không có đơn ${code}`);
  // Chính giao dịch này đã khớp đơn ở lần xử lý trước (dừng trước khi kịp lưu kết quả) → vẫn là MATCHED
  if (order.transfer?.transactionId === String(p.id)) return { result: "MATCHED", order };
  // Cùng một khoản chuyển nhưng đã được kênh kia (đối soát API ↔ webhook) ghi trước: id hai kênh khác nhau,
  // nên so mã tham chiếu + số tiền + thời điểm ngân hàng ghi nhận (mã tham chiếu một mình không unique)
  const t = order.transfer;
  if (t?.referenceCode && t.referenceCode === p.referenceCode && t.amount === p.transferAmount && t.transactionDate && t.transactionDate.getTime() === vnDate(p.transactionDate)?.getTime()) return { result: "MATCHED", order };
  let reason;
  if (order.payment !== "VIETQR") reason = "Đơn không chọn chuyển khoản";
  else if (order.ship === "CANCELLED") reason = "Đơn đã hủy, cần hoàn tiền";
  else if (order.paid !== "UNPAID") reason = "Đơn đã thanh toán trước đó, cần hoàn tiền lần chuyển này";
  else if (order.transfer) reason = `Đơn đã có chuyển khoản khớp (SePay #${order.transfer.transactionId}), cần hoàn tiền lần chuyển này`;
  else reason = `Sai số tiền: nhận ${vnd(p.transferAmount)}₫, đơn ${vnd(order.total)}₫, cần hoàn tiền`;
  // Ghi vào lịch sử đơn để nhân viên thấy ngay trong trang đơn
  await Order.updateOne(
    { _id: order._id },
    { $push: { log: { t: new Date(), msg: `Chuyển khoản không khớp: nhận ${vnd(p.transferAmount)}₫ (SePay #${p.id}). ${reason}.`, by: "Webhook" } }, $inc: { __v: 1 } },
  );
  return ignore(reason, order);
}

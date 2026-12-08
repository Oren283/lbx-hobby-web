// Payment Service: hết hạn thanh toán và tra cứu giao dịch cho admin (API.md §7.4b, §8.12).
// Nghiệp vụ xác nhận tiền nằm ở payment.webhook.js (cùng đường với đối soát).
import { Order } from "../orders/order.model.js";
import { PaymentEvent } from "./payment.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { env } from "../../config/env.js";
import { csv, skipOf, escapeRegex } from "../../utils/query.js";
import { dateRange } from "../../utils/format.js";

/** Điều kiện "đơn VietQR còn chờ tiền": cũng là điều kiện để được hủy vì hết hạn. */
const awaiting = { payment: "VIETQR", paid: "UNPAID", ship: "PENDING", transfer: { $exists: false } };

/** Thời điểm hết hạn thanh toán của đơn (null = không hết hạn). */
export const paymentDeadline = (order) => (env.PAYMENT_EXPIRE_MIN ? new Date(order.createdAt.getTime() + env.PAYMENT_EXPIRE_MIN * 60_000) : null);

/**
 * Hủy đơn VietQR quá hạn mà chưa nhận được tiền. Mỗi đơn là MỘT lệnh update có điều kiện (cùng điều kiện với webhook),
 * nên webhook tới cùng lúc chỉ có một bên thắng: đơn đã PAID / đã có giao dịch khớp thì không bị hủy.
 * Hàng chưa bị trừ kho ở PENDING nên không cần hoàn kho. Tiền về sau khi đã hủy → webhook ghi IGNORED "cần hoàn tiền".
 * @returns {Promise<string[]>} mã các đơn đã hủy
 */
export async function expireUnpaidOrders(now = new Date()) {
  if (!env.PAYMENT_EXPIRE_MIN) return [];
  const cutoff = new Date(now.getTime() - env.PAYMENT_EXPIRE_MIN * 60_000);
  const stale = await Order.find({ ...awaiting, createdAt: { $lt: cutoff } }).select("code").limit(200).lean();
  const done = [];
  for (const { code } of stale) {
    const r = await Order.updateOne(
      { code, ...awaiting, createdAt: { $lt: cutoff } },
      {
        $set: { ship: "CANCELLED", cancelReason: "Hết hạn thanh toán" },
        $push: { log: { t: new Date(), msg: `Hết hạn thanh toán sau ${env.PAYMENT_EXPIRE_MIN} phút, đơn tự hủy`, by: "Hệ thống" } },
        $inc: { __v: 1 },
      },
    );
    if (r.modifiedCount) done.push(code);
  }
  return done;
}

/** Số tài khoản che còn 4 số cuối (chỉ hiển thị trong admin). */
const mask = (s) => (s ? `••••${String(s).slice(-4)}` : undefined);

export function toApi(e, { raw = false } = {}) {
  return {
    id: String(e._id),
    transactionId: e.transactionId,
    source: e.source ?? "webhook",
    result: e.result,
    reason: e.reason,
    orderCode: e.orderCode,
    amount: e.amount,
    transferType: e.transferType,
    gateway: e.gateway,
    accountNumber: mask(e.accountNumber),
    referenceCode: e.referenceCode,
    transactionDate: e.transactionDate,
    createdAt: e.createdAt,
    ...(raw && e.raw ? { raw: e.raw } : {}),
  };
}

/** GET /admin/payments: lọc theo kết quả, nguồn, khoảng ngày; q tìm theo mã đơn / mã giao dịch / mã tham chiếu. */
export async function listEvents(query) {
  const f = {};
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), "i");
    f.$or = [{ orderCode: rx }, { transactionId: rx }, { referenceCode: rx }];
  }
  for (const k of ["result", "source"]) {
    const v = csv(query[k]);
    if (v.length) f[k] = { $in: v };
  }
  const range = dateRange(query.from, query.to);
  if (range) f.createdAt = range;
  const [items, total, rows] = await Promise.all([
    PaymentEvent.find(f).sort({ createdAt: -1, _id: -1 }).skip(skipOf(query)).limit(query.limit),
    PaymentEvent.countDocuments(f),
    PaymentEvent.aggregate([{ $match: { ...f, result: { $exists: true } } }, { $group: { _id: "$result", n: { $sum: 1 }, amount: { $sum: "$amount" } } }]),
  ]);
  const counts = { RECEIVED: 0, MATCHED: 0, IGNORED: 0 };
  for (const r of rows) counts[r._id] = r.n;
  return { items: items.map((e) => toApi(e)), total, counts };
}

/** GET /admin/payments/:transactionId (kèm payload gốc nếu được phép) và đơn liên quan. */
export async function getEvent(transactionId, { withRaw }) {
  const e = await PaymentEvent.findOne({ transactionId }).select(withRaw ? "+raw" : "");
  if (!e) throw new ApiError("NOT_FOUND", "Không tìm thấy giao dịch.");
  const order = e.orderCode ? await Order.findOne({ code: e.orderCode }).select("code total paid ship payment createdAt") : null;
  return {
    ...toApi(e, { raw: withRaw }),
    order: order && { code: order.code, total: order.total, paid: order.paid, ship: order.ship, createdAt: order.createdAt },
  };
}

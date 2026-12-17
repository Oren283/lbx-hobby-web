// Giao dịch thanh toán (API.md §7.18, §8.19). order.paid vẫn là trạng thái tóm tắt các trang đơn hàng dùng;
// payment_transactions ghi lại từng lần thanh toán và từng khoản tiền đi qua.
// File này KHÔNG import order.service (order.service gọi vào đây), để không vòng phụ thuộc.
import { PaymentTransaction, effectiveStatus } from "./paymentTransaction.model.js";
import { WebhookLog } from "./webhookLog.model.js";
import { Order } from "../orders/order.model.js";
import { nextSeq } from "../counters/counter.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { withTransaction, opts } from "../../utils/transaction.js";
import { csv, skipOf, escapeRegex } from "../../utils/query.js";
import { vnd, dateRange, dayBoundVN } from "../../utils/format.js";
import { env } from "../../config/env.js";

const notFound = () => new ApiError("NOT_FOUND", "Không tìm thấy đơn hàng.");
const txCode = async (session) => `GD${String(await nextSeq("GD", session)).padStart(6, "0")}`;

/** Đơn đặt cọc (§8.17) mà mới trả cọc thì là DEPOSIT, trả nốt là REMAINDER, còn lại FULL. */
export const kindFor = (prevPaid, nextPaid) => (prevPaid === "DEPOSITED" ? "REMAINDER" : nextPaid === "DEPOSITED" ? "DEPOSIT" : "FULL");

/* ───────────── Ghi giao dịch (order.service gọi, trong cùng transaction) ───────────── */

/** Mở giao dịch PENDING (VietQR lúc tạo đơn, mỗi URL VNPay). */
export async function openPending(order, { method, ref, expiresAt, source = "CHECKOUT", by = "Hệ thống", amountDue }, session) {
  const [tx] = await PaymentTransaction.create(
    [
      {
        code: await txCode(session),
        orderCode: order.code,
        kind: order.paid === "DEPOSITED" ? "REMAINDER" : order.dueNow() < order.total ? "DEPOSIT" : "FULL",
        method,
        source,
        ref,
        amountDue: amountDue ?? order.dueNow(),
        expiresAt: expiresAt ?? new Date(Date.now() + env.PAYMENT_EXPIRE_HOURS * 3600_000),
        by,
      },
    ],
    opts(session),
  );
  return tx;
}

/** Đóng các giao dịch PENDING còn lại của đơn (đã trả bằng giao dịch khác → EXPIRED, đơn hủy → FAILED). */
export async function closePending(orderCode, status, reason, session, exceptId) {
  const filter = { orderCode, status: "PENDING" };
  if (exceptId) filter._id = { $ne: exceptId };
  await PaymentTransaction.updateMany(filter, { $set: { status, reason } }, opts(session));
}

/**
 * Tiền về từ cổng (webhook / IPN / return): giao dịch PENDING khớp → SUCCESS, không có thì tạo mới.
 * Gọi SAU khi đã đổi order.paid; `kind` tính từ trạng thái trước đó.
 */
export async function recordReceived(order, { method, kind, amount, bankRef, ref, source, by, note = "" }, session) {
  const filter = { orderCode: order.code, status: "PENDING", method };
  if (ref) filter.ref = ref;
  let tx = await PaymentTransaction.findOne(filter, null, opts(session)).sort({ createdAt: -1 });
  const now = new Date();
  if (tx) {
    tx.set({ status: "SUCCESS", kind, amountReceived: amount, bankRef, paidAt: now, source, by, reason: undefined, ...(note ? { note } : {}) });
    await tx.save(opts(session));
  } else {
    [tx] = await PaymentTransaction.create(
      [{ code: await txCode(session), orderCode: order.code, kind, method, source, ref, bankRef, amountDue: amount, amountReceived: amount, status: "SUCCESS", paidAt: now, by, note }],
      opts(session),
    );
  }
  await closePending(order.code, "EXPIRED", "Đã thanh toán bằng giao dịch khác", session, tx._id);
  return tx;
}

/** Giao dịch thất bại. Tiền đã về mà đơn không nhận (thiếu, đã trả, đã hủy) vẫn ghi amountReceived để đối soát. */
export async function recordFailed(order, { method, amount = 0, bankRef, ref, reason, source, by }, session) {
  const filter = { orderCode: order.code, status: "PENDING", method };
  if (ref) filter.ref = ref;
  // VietQR: tiền về nhưng không áp được vào đơn → ghi riêng, không đụng giao dịch đang chờ
  let tx = ref ? await PaymentTransaction.findOne(filter, null, opts(session)).sort({ createdAt: -1 }) : null;
  // VNPay gửi kết quả thất bại 2 lần (trang return + IPN): lần sau không ghi thêm
  if (!tx && ref) {
    const done = await PaymentTransaction.findOne({ orderCode: order.code, ref, status: "FAILED" }, null, opts(session));
    if (done) return done;
  }
  if (tx) {
    tx.set({ status: "FAILED", amountReceived: amount, bankRef, reason, source, by });
    await tx.save(opts(session));
  } else {
    [tx] = await PaymentTransaction.create(
      [{ code: await txCode(session), orderCode: order.code, kind: order.paid === "DEPOSITED" ? "REMAINDER" : order.dueNow() < order.total ? "DEPOSIT" : "FULL", method, source, ref, bankRef, amountDue: order.dueNow(), amountReceived: amount, status: "FAILED", reason, by }],
      opts(session),
    );
  }
  return tx;
}

/** Nhân viên ghi nhận tiền (nút thanh toán ở trang đơn, COD tự thu): SUCCESS nguồn MANUAL. */
export async function recordManual(order, { kind, amount, method, bankRef, note = "", by, amountDue }, session) {
  const [tx] = await PaymentTransaction.create(
    [{ code: await txCode(session), orderCode: order.code, kind, method: method ?? order.payment, source: "MANUAL", bankRef, amountDue: amountDue ?? amount, amountReceived: amount, status: "SUCCESS", paidAt: new Date(), by, note }],
    opts(session),
  );
  if (kind !== "REFUND") await closePending(order.code, "EXPIRED", "Đã thanh toán bằng giao dịch khác", session, tx._id);
  return tx;
}

/* ───────────── Số tiền của một đơn ───────────── */

/** Đã thu / đã hoàn theo giao dịch SUCCESS. Đơn cũ thiếu giao dịch: suy ra từ order.paid. */
export async function moneyOf(order, session) {
  const txs = await PaymentTransaction.find({ orderCode: order.code }, null, opts(session)).sort({ createdAt: -1 });
  let received = 0;
  let refunded = 0;
  for (const t of txs) {
    if (t.status !== "SUCCESS") continue;
    if (t.kind === "REFUND") refunded += t.amountReceived;
    else received += t.amountReceived;
  }
  const implied = order.paid === "PAID" ? order.total : order.paid === "DEPOSITED" ? order.dueNow() : 0;
  return { txs, received: Math.max(received, implied), refunded };
}

export function summaryOf(order, { txs, received, refunded }) {
  return {
    orderCode: order.code,
    payment: order.payment,
    paid: order.paid,
    ship: order.ship,
    total: order.total,
    depositDue: order.depositDue ?? null,
    dueNow: order.dueNow(),
    received,
    refunded,
    remaining: order.ship === "CANCELLED" ? 0 : Math.max(0, order.total - received),
    transactions: txs.map((t) => t.toApi()),
  };
}

/** GET /admin/payments/orders/:code */
export async function orderSummary(code) {
  const order = await Order.findOne({ code });
  if (!order) throw notFound();
  return summaryOf(order, await moneyOf(order));
}

/* ───────────── Admin: thu tiền, hoàn tiền, đối soát ───────────── */

const amountError = (message) => new ApiError("VALIDATION_ERROR", undefined, { fields: { amount: message } });

/**
 * POST /admin/payments/orders/:code/collect: UNPAID cần ≥ dueNow (→ DEPOSITED hoặc PAID), DEPOSITED cần ≥ phần còn lại (→ PAID).
 * @returns {{ transaction, order, kind }}
 */
export async function collect(code, { method, amount, bankRef, note }, staff) {
  return withTransaction(async (session) => {
    const order = await Order.findOne({ code }, null, opts(session));
    if (!order) throw notFound();
    if (order.ship === "CANCELLED" || !["UNPAID", "DEPOSITED"].includes(order.paid)) {
      throw new ApiError("INVALID_TRANSITION", "Đơn này không cần thu thêm tiền.");
    }
    const money = await moneyOf(order, session);
    const prev = order.paid;
    const need = prev === "UNPAID" ? order.dueNow() : order.total - money.received;
    if (amount < need) throw amountError(`Cần thu ít nhất ${vnd(need)}₫.`);
    const next = money.received + amount >= order.total ? "PAID" : "DEPOSITED";
    order.paid = next;
    order.addLog(next === "DEPOSITED" ? `Xác nhận đã nhận cọc ${vnd(amount)}₫` : `Xác nhận đã thu ${vnd(amount)}₫`, staff.name);
    await order.save();
    const kind = kindFor(prev, next);
    const tx = await recordManual(order, { kind, amount, method, bankRef, note, by: staff.name, amountDue: need }, session);
    return { transaction: tx.toApi(), kind, order: summaryOf(order, await moneyOf(order, session)) };
  });
}

/** POST /admin/payments/refunds: chỉ đơn đã hủy đang PAID/DEPOSITED; hoàn ≤ đã thu − đã hoàn; đơn thành REFUNDED. */
export async function refund({ orderCode, amount, method, bankRef, reason }, staff, session) {
  const run = async (session) => {
    const order = await Order.findOne({ code: orderCode }, null, opts(session));
    if (!order) throw notFound();
    if (order.ship !== "CANCELLED" || !["PAID", "DEPOSITED"].includes(order.paid)) {
      throw new ApiError("INVALID_TRANSITION", "Chỉ hoàn tiền cho đơn đã hủy và đã nhận tiền.");
    }
    const money = await moneyOf(order, session);
    const max = money.received - money.refunded;
    if (amount > max) throw amountError(`Chỉ hoàn được tối đa ${vnd(max)}₫.`);
    order.paid = "REFUNDED";
    order.addLog(`Hoàn tiền ${vnd(amount)}₫${reason ? ` · ${reason}` : ""}`, staff.name);
    await order.save();
    const tx = await recordManual(order, { kind: "REFUND", amount, method: method ?? order.payment, bankRef, note: reason ?? "", by: staff.name }, session);
    return { transaction: tx.toApi(), order: summaryOf(order, await moneyOf(order, session)) };
  };
  return session !== undefined ? run(session) : withTransaction(run);
}

/** POST /admin/payments/:id/reconcile */
export async function reconcile(id, { reconciled, note }, staff) {
  const tx = await PaymentTransaction.findById(id);
  if (!tx) throw new ApiError("NOT_FOUND", "Không tìm thấy giao dịch.");
  tx.set(reconciled ? { reconciled: true, reconciledAt: new Date(), reconciledBy: staff.name, reconcileNote: note ?? "" } : { reconciled: false, reconciledAt: null, reconciledBy: null, reconcileNote: note ?? "" });
  await tx.save();
  return tx.toApi();
}

/* ───────────── Danh sách giao dịch ───────────── */

/** Điều kiện theo trạng thái thực tế (PENDING quá hạn = EXPIRED). */
function statusCond(s, now) {
  if (s === "EXPIRED") return { $or: [{ status: "EXPIRED" }, { status: "PENDING", expiresAt: { $lt: now } }] };
  if (s === "PENDING") return { status: "PENDING", $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }] };
  return { status: s };
}

function baseFilter(query) {
  const and = [];
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), "i");
    and.push({ $or: [{ code: rx }, { orderCode: rx }, { bankRef: rx }, { ref: rx }] });
  }
  for (const k of ["kind", "method", "source"]) {
    const v = csv(query[k]);
    if (v.length) and.push({ [k]: { $in: v } });
  }
  if (query.reconciled !== undefined) and.push({ reconciled: query.reconciled });
  const range = dateRange(query.from, query.to);
  if (range) and.push({ createdAt: range });
  return and;
}

const STATUSES = ["PENDING", "SUCCESS", "FAILED", "EXPIRED"];

/** GET /admin/payments */
export async function list(query) {
  const now = new Date();
  const base = baseFilter(query);
  const statuses = csv(query.status);
  const filter = { $and: [...base, ...(statuses.length ? [{ $or: statuses.map((s) => statusCond(s, now)) }] : [])] };
  if (!filter.$and.length) delete filter.$and;
  const baseOnly = base.length ? { $and: base } : {};

  const [items, total, sumRows, ...countArr] = await Promise.all([
    PaymentTransaction.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skipOf(query)).limit(query.limit),
    PaymentTransaction.countDocuments(filter),
    PaymentTransaction.aggregate([{ $match: { ...baseOnly, status: "SUCCESS" } }, { $group: { _id: { $eq: ["$kind", "REFUND"] }, n: { $sum: "$amountReceived" } } }]),
    ...STATUSES.map((s) => PaymentTransaction.countDocuments({ $and: [...base, statusCond(s, now)] })),
  ]);
  const counts = Object.fromEntries(STATUSES.map((s, i) => [s, countArr[i]]));
  counts.all = countArr.reduce((s, n) => s + n, 0);
  const sums = { received: sumRows.find((r) => r._id === false)?.n ?? 0, refunded: sumRows.find((r) => r._id === true)?.n ?? 0 };
  return { items: items.map((t) => t.toApi()), total, counts, sums };
}

/* ───────────── Lịch sử IPN / webhook ───────────── */

/** Ghi lịch sử, không bao giờ làm hỏng request của cổng thanh toán. */
export async function logWebhook(entry) {
  try {
    const payload = { ...(entry.payload ?? {}) };
    delete payload.vnp_SecureHash;
    await WebhookLog.create({ ...entry, payload });
  } catch (err) {
    console.warn("⚠️  Không ghi được lịch sử webhook:", err.message);
  }
}

/** GET /admin/payments/webhooks */
export async function listWebhooks(query) {
  const filter = {};
  for (const k of ["provider", "result"]) {
    const v = csv(query[k]);
    if (v.length) filter[k] = { $in: v };
  }
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ orderCode: rx }, { transactionId: rx }];
  }
  const [items, total] = await Promise.all([
    WebhookLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skipOf(query)).limit(query.limit),
    WebhookLog.countDocuments(filter),
  ]);
  return { items: items.map((l) => l.toJSON()), total };
}

/* ───────────── Đối soát ───────────── */

const ymdVN = (d) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

/** GET /admin/payments/reconciliation: tổng theo phương thức + các điểm lệch cần xử lý. */
export async function reconciliation(query) {
  const to = query.to ?? ymdVN(new Date());
  const from = query.from ?? ymdVN(new Date(dayBoundVN(to, false).getTime() - 29 * 864e5));
  const range = { $gte: dayBoundVN(from, false), $lte: dayBoundVN(to, true) };

  const [success, failed, unmatched, paidOrders, refundDue] = await Promise.all([
    PaymentTransaction.find({ status: "SUCCESS", paidAt: range }),
    PaymentTransaction.find({ status: "FAILED", amountReceived: { $gt: 0 }, createdAt: range }),
    WebhookLog.find({ result: { $in: ["NOT_FOUND", "MISMATCH"] }, amount: { $gt: 0 }, createdAt: range }).limit(100),
    Order.find({ paid: { $in: ["PAID", "DEPOSITED"] }, createdAt: range }).select("code paid total depositDue createdAt"),
    Order.find({ ship: "CANCELLED", paid: { $in: ["PAID", "DEPOSITED"] } }).select("code paid total depositDue updatedAt").limit(100),
  ]);

  const byMethod = new Map();
  const totals = { count: 0, received: 0, refunded: 0, net: 0, reconciled: 0, unreconciled: 0 };
  for (const t of success) {
    const m = byMethod.get(t.method) ?? { method: t.method, count: 0, received: 0, refunded: 0, net: 0 };
    m.count += 1;
    if (t.kind === "REFUND") m.refunded += t.amountReceived;
    else m.received += t.amountReceived;
    m.net = m.received - m.refunded;
    byMethod.set(t.method, m);
    totals.count += 1;
    totals[t.reconciled ? "reconciled" : "unreconciled"] += 1;
  }
  for (const m of byMethod.values()) {
    totals.received += m.received;
    totals.refunded += m.refunded;
  }
  totals.net = totals.received - totals.refunded;

  const issues = [];
  for (const t of success) {
    if (t.kind !== "REFUND" && t.amountReceived !== t.amountDue) {
      issues.push({ type: "AMOUNT_MISMATCH", orderCode: t.orderCode, txCode: t.code, txId: String(t._id), amount: t.amountReceived, message: `Nhận ${vnd(t.amountReceived)}₫, cần ${vnd(t.amountDue)}₫`, at: t.paidAt });
    }
  }
  for (const t of failed) {
    issues.push({ type: "MONEY_NOT_APPLIED", orderCode: t.orderCode, txCode: t.code, txId: String(t._id), amount: t.amountReceived, message: `Tiền đã về nhưng chưa ghi vào đơn: ${t.reason ?? ""}`.trim(), at: t.createdAt });
  }
  for (const l of unmatched) {
    issues.push({ type: "UNMATCHED", orderCode: l.orderCode, amount: l.amount, message: `${l.provider === "vnpay" ? "VNPay" : "VietQR"} ${l.transactionId ?? ""}: ${l.message}`.trim(), at: l.createdAt });
  }
  const withTx = new Set(await PaymentTransaction.distinct("orderCode", { status: "SUCCESS", kind: { $ne: "REFUND" }, orderCode: { $in: paidOrders.map((o) => o.code) } }));
  for (const o of paidOrders) {
    if (!withTx.has(o.code)) issues.push({ type: "ORDER_WITHOUT_TX", orderCode: o.code, amount: o.paid === "PAID" ? o.total : o.dueNow(), message: "Đơn đã ghi nhận thanh toán nhưng không có giao dịch thành công", at: o.createdAt });
  }
  for (const o of refundDue) {
    issues.push({ type: "REFUND_DUE", orderCode: o.code, amount: o.paid === "PAID" ? o.total : o.dueNow(), message: "Đơn đã hủy, chưa hoàn tiền", at: o.updatedAt });
  }
  issues.sort((a, b) => new Date(b.at) - new Date(a.at));
  return { from, to, byMethod: [...byMethod.values()], totals, issues };
}

export { effectiveStatus };

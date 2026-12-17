// Đổi trả sau khi giao (API.md §2.26, §6.7b, §7.4, §8.23).
import { ReturnRequest } from "./return.model.js";
import { Order } from "../orders/order.model.js";
import { loadForViewer } from "../orders/order.service.js";
import { restockForReturn, deductForExchange } from "../inventory/inventory.service.js";
import { recordManual } from "../payments/payment.service.js";
import { nextSeq } from "../counters/counter.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { withTransaction, opts } from "../../utils/transaction.js";
import { csv, skipOf, escapeRegex } from "../../utils/query.js";
import { vnd } from "../../utils/format.js";
import { env } from "../../config/env.js";
import { RETURN_STATUS, RETURN_LABEL } from "../../constants/enums.js";

const OPEN = ["REQUESTED", "APPROVED", "RECEIVED"];
const NEXT = { REQUESTED: ["APPROVED", "REJECTED"], APPROVED: ["RECEIVED"], RECEIVED: ["COMPLETED"] };
/** Duyệt / từ chối / hoàn tất liên quan tiền và chính sách: chỉ owner, manager, sales (§4). Kho chỉ nhận hàng trả. */
const MONEY_ROLES = ["owner", "manager", "sales"];
const DAY = 86_400_000;

const notFound = () => new ApiError("NOT_FOUND", "Không tìm thấy yêu cầu đổi trả.");
const returnCode = async (session) => `DT${String(await nextSeq("DT", session)).padStart(6, "0")}`;

/** Số lượng còn được trả theo sku = đã mua − đã yêu cầu (trừ yêu cầu bị từ chối). */
function returnableOf(order, requests) {
  const bought = new Map();
  for (const it of order.items) {
    const cur = bought.get(it.sku);
    bought.set(it.sku, { sku: it.sku, name: it.name, price: it.price, qty: (cur?.qty ?? 0) + it.qty });
  }
  for (const r of requests) {
    if (r.status === "REJECTED") continue;
    for (const it of r.items) {
      const cur = bought.get(it.sku);
      if (cur) cur.qty -= it.qty;
    }
  }
  return [...bought.values()].map((x) => ({ ...x, qty: Math.max(0, x.qty) }));
}

/** Điều kiện đổi trả của đơn (§8.23). */
function eligibilityOf(order, requests) {
  const returnable = returnableOf(order, requests);
  if (order.ship !== "DELIVERED") return { eligible: false, reason: "Đơn hàng chưa giao xong, chưa thể đổi trả.", deadline: null, returnable };
  const deadline = new Date(new Date(order.deliveredTime()).getTime() + env.RETURN_WINDOW_DAYS * DAY);
  if (Date.now() > deadline.getTime()) return { eligible: false, reason: `Đơn hàng đã quá hạn đổi trả ${env.RETURN_WINDOW_DAYS} ngày.`, deadline, returnable };
  if (requests.some((r) => OPEN.includes(r.status))) return { eligible: false, reason: "Đơn hàng đang có yêu cầu đổi trả chưa xử lý xong.", deadline, returnable };
  if (!returnable.some((x) => x.qty > 0)) return { eligible: false, reason: "Mọi sản phẩm trong đơn đã được yêu cầu đổi trả.", deadline, returnable };
  return { eligible: true, reason: null, deadline, returnable };
}

/* ───────────── Storefront ───────────── */

/** GET /orders/:code/returns */
export async function listForOrder(code, key, customer) {
  const order = await loadForViewer(code, key, customer);
  const requests = await ReturnRequest.find({ orderCode: order.code }).sort({ createdAt: -1 });
  const e = eligibilityOf(order, requests);
  return { ...e, deadline: e.deadline?.toISOString() ?? null, items: requests.map((r) => r.toApi()) };
}

/** POST /orders/:code/returns */
export async function create(code, key, customer, body) {
  const viewed = await loadForViewer(code, key, customer); // quyền xem đơn, sai thì 404
  const ret = await withTransaction(async (session) => {
    const order = await Order.findOne({ code: viewed.code }, null, opts(session));
    const requests = await ReturnRequest.find({ orderCode: order.code }, null, opts(session));
    const e = eligibilityOf(order, requests);
    if (!e.eligible) {
      if (requests.some((r) => OPEN.includes(r.status))) throw new ApiError("CONFLICT", e.reason);
      throw new ApiError("RETURN_NOT_ALLOWED", e.reason);
    }
    // Gộp dòng trùng sku rồi so với số còn được trả
    const want = new Map();
    for (const it of body.items) want.set(it.sku, (want.get(it.sku) ?? 0) + it.qty);
    const left = new Map(e.returnable.map((x) => [x.sku, x]));
    const over = [...want].filter(([sku, qty]) => qty > (left.get(sku)?.qty ?? 0)).map(([sku]) => ({ sku, available: left.get(sku)?.qty ?? 0 }));
    if (over.length) throw new ApiError("RETURN_NOT_ALLOWED", "Số lượng đổi trả vượt quá số đã mua.", { items: over });

    const [doc] = await ReturnRequest.create(
      [
        {
          code: await returnCode(session),
          orderCode: order.code,
          customer: { name: order.customer.name, phone: order.customer.phone, email: order.customer.email },
          items: [...want].map(([sku, qty]) => ({ sku, name: left.get(sku).name, price: left.get(sku).price, qty })),
          reason: body.reason,
          resolution: body.resolution,
          note: body.note,
          log: [{ t: new Date(), msg: "Khách gửi yêu cầu đổi trả", by: "Khách hàng" }],
        },
      ],
      opts(session),
    );
    order.addLog(`Khách yêu cầu đổi trả ${doc.code}`, "Khách hàng");
    await order.save();
    return doc;
  });
  return ret.toApi();
}

/* ───────────── Admin ───────────── */

/** GET /admin/returns (+ meta.counts theo trạng thái, đếm theo các bộ lọc trừ status) */
export async function listAdmin(query) {
  const base = {};
  if (query.orderCode) base.orderCode = query.orderCode;
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), "i");
    base.$or = [{ code: rx }, { orderCode: rx }, { "customer.name": rx }, { "customer.phone": rx }];
  }
  const filter = { ...base };
  const statuses = csv(query.status).filter((s) => RETURN_STATUS.includes(s));
  if (statuses.length) filter.status = { $in: statuses };
  const [items, total, rows] = await Promise.all([
    ReturnRequest.find(filter).sort({ createdAt: -1 }).skip(skipOf(query)).limit(query.limit),
    ReturnRequest.countDocuments(filter),
    ReturnRequest.aggregate([{ $match: base }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const counts = Object.fromEntries(RETURN_STATUS.map((s) => [s, 0]));
  for (const r of rows) counts[r._id] = r.n;
  return { items: items.map((r) => r.toApi({ admin: true })), total, counts };
}

/**
 * POST /admin/returns/:code/status: chuyển 1 bước theo §8.23, ghi nhật ký vào yêu cầu và đơn.
 * RECEIVED (restock) nhập lại kho; COMPLETED hoàn tiền (REFUND) hoặc xuất hàng đổi (EXCHANGE).
 */
export async function setStatus(code, { status, note, restock, refundAmount }, staff) {
  const doc = await withTransaction(async (session) => {
    const ret = await ReturnRequest.findOne({ code }, null, opts(session));
    if (!ret) throw notFound();
    if (!(NEXT[ret.status] ?? []).includes(status)) throw new ApiError("INVALID_TRANSITION", "Không thể chuyển trạng thái yêu cầu đổi trả.");
    if (status !== "RECEIVED" && !MONEY_ROLES.includes(staff.role)) throw new ApiError("FORBIDDEN");
    if (status === "REJECTED" && !note) throw new ApiError("VALIDATION_ERROR", undefined, { fields: { note: "Vui lòng nhập lý do từ chối." } });
    const order = await Order.findOne({ code: ret.orderCode }, null, opts(session));
    if (!order) throw new ApiError("NOT_FOUND", "Không tìm thấy đơn hàng.");

    let detail = RETURN_LABEL[status];
    if (status === "RECEIVED") {
      ret.restocked = restock;
      detail += restock ? " · nhập lại kho" : " · không nhập kho (hàng lỗi)";
    }
    if (status === "COMPLETED" && ret.resolution === "REFUND") {
      const max = ret.value();
      const amount = refundAmount ?? max;
      if (amount > max) throw new ApiError("VALIDATION_ERROR", undefined, { fields: { refundAmount: `Tối đa ${vnd(max)}₫.` } });
      ret.refundAmount = amount;
      detail += ` · hoàn ${vnd(amount)}₫`;
    }
    if (status === "COMPLETED" && ret.resolution === "EXCHANGE") detail += " · đã gửi hàng đổi";
    if (note) {
      ret.staffNote = note;
      detail += ` · ${note}`;
    }
    ret.status = status;
    ret.addLog(detail, staff.name);
    await ret.save(opts(session));
    order.addLog(`Đổi trả ${ret.code}: ${detail}`, staff.name);
    await order.save();

    if (status === "RECEIVED" && restock) await restockForReturn(ret, staff.name, session);
    if (status === "COMPLETED" && ret.resolution === "EXCHANGE") await deductForExchange(ret, staff.name, session);
    if (status === "COMPLETED" && ret.resolution === "REFUND") {
      await recordManual(order, { kind: "REFUND", amount: ret.refundAmount, method: "BANK", note: `Đổi trả ${ret.code}`, by: staff.name }, session);
    }
    return ret;
  });
  return doc.toApi({ admin: true });
}

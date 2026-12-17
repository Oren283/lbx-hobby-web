// Nghiệp vụ đơn hàng (API.md §6.5–6.7, §7.4, §8.1–8.6).
import crypto from "node:crypto";
import { Order } from "./order.model.js";
import { PaymentEvent } from "./paymentEvent.model.js";
import { priceCart } from "./pricing.service.js";
import { Store } from "../stores/store.model.js";
import { consumePromo } from "../promos/promo.service.js";
import { nextSeq } from "../counters/counter.service.js";
import { deductForOrder, restockForOrder } from "../inventory/inventory.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { withTransaction, opts } from "../../utils/transaction.js";
import { csv, skipOf, parseSort, escapeRegex } from "../../utils/query.js";
import { vnd, fmtDateVN, dateRange } from "../../utils/format.js";
import { sha256 } from "../../utils/tokens.js";
import { SHIP_STATUS, SHIP_LABEL, PAY_LABEL } from "../../constants/enums.js";
import { env } from "../../config/env.js";
import { vnpayEnabled, buildPayUrl, verifyParams, codeFromTxnRef, failMessage, txnRefFor } from "./vnpay.js";
import { openPending, closePending, recordReceived, recordFailed, recordManual, kindFor } from "../payments/payment.service.js";
import { linkPreorders } from "../preorders/preorder.link.js";
import { sendOrderConfirmation } from "./order.mail.js";

const notFound = () => new ApiError("NOT_FOUND", "Không tìm thấy đơn hàng.");
const FLOW = { SHIP: ["PENDING", "PROCESSING", "SHIPPING", "DELIVERED"], PICKUP: ["PENDING", "PROCESSING", "DELIVERED"] };
const FINAL = ["DELIVERED", "CANCELLED"];
const OUT_STATES = ["SHIPPING", "DELIVERED"];

/* ───────────── Hiển thị cho storefront ───────────── */

function vietqrInfo(order) {
  const { VIETQR_BIN: bin, VIETQR_ACCOUNT: account, VIETQR_ACCOUNT_NAME: accountName } = env;
  const qs = new URLSearchParams({ amount: String(order.dueNow()), addInfo: order.code, accountName });
  return { bin, account, accountName, amount: order.dueNow(), addInfo: order.code, qrUrl: `https://img.vietqr.io/image/${bin}-${account}-compact2.png?${qs}` };
}

/** Order + paymentInfo (khi còn chờ chuyển khoản). */
export function toStorefront(order) {
  const o = order.toApi();
  if (order.payment === "VIETQR" && order.paid === "UNPAID" && order.ship !== "CANCELLED") o.paymentInfo = { vietqr: vietqrInfo(order) };
  return o;
}

/* ───────────── Checkout ───────────── */

export async function quote(input) {
  const q = await priceCart(input);
  await linkPreorders(q.items); // báo hết suất đặt trước ngay ở bước báo giá (§8.20)
  return q;
}

/** POST /orders: tạo đơn trong 1 transaction, KHÔNG trừ kho (hàng chuyển sang "đang giữ", §8.3). `ip` dùng cho VNPay. */
export async function createOrder(input, customer, ip) {
  if (input.payment === "VNPAY" && !vnpayEnabled()) throw new ApiError("PAYMENT_UNAVAILABLE");
  const accessKey = crypto.randomBytes(24).toString("base64url"); // 32 ký tự

  const order = await withTransaction(async (session) => {
    const q = await priceCart(input, { session, checkPrices: true });

    if (q.depositDue != null && input.payment === "COD") {
      const message = "Đơn có hàng đặt trước cần đặt cọc online, không dùng được COD.";
      throw new ApiError("VALIDATION_ERROR", message, { fields: { payment: message } });
    }

    let storeId;
    if (input.method === "PICKUP") {
      const store = await Store.findOne({ _id: input.storeId, status: "OPEN" }, null, opts(session));
      if (!store) throw new ApiError("VALIDATION_ERROR", undefined, { fields: { storeId: "Cửa hàng không tồn tại hoặc đang đóng cửa." } });
      storeId = store._id;
    }
    if (q.promo) await consumePromo(q.promo.code, session);

    // Dòng đặt cọc của sản phẩm đang mở đợt đặt trước: gắn đợt + kiểm tra số suất (§8.20)
    const preorderIds = await linkPreorders(q.items, session);

    const code = `WEB${await nextSeq("order", session)}`;
    const [doc] = await Order.create(
      [
        {
          code,
          customer: { ...input.customer, ...(customer ? { customerId: customer._id } : {}) },
          method: input.method,
          address: input.method === "SHIP" ? input.address : "",
          province: input.method === "SHIP" ? input.province : "",
          storeId,
          payment: input.payment,
          note: input.note,
          promoCode: q.promo?.code,
          items: q.items.map(({ sku, name, price, qty, deposit }) => ({ sku, name, price, qty, deposit, preorderId: preorderIds.get(sku) })),
          subtotal: q.subtotal,
          discount: q.discount,
          fee: q.fee,
          total: q.total,
          depositDue: q.depositDue,
          log: [{ t: new Date(), msg: "Đơn hàng được tạo từ website", by: "Hệ thống" }],
          accessKeyHash: sha256(accessKey),
        },
      ],
      opts(session),
    );
    // Giao dịch chờ chuyển khoản (§8.19)
    if (doc.payment === "VIETQR") await openPending(doc, { method: "VIETQR" }, session);
    return doc;
  });

  const out = { ...toStorefront(order), accessKey };
  // COD: đặt hàng thành công ngay → email khách + shop (gửi nền, §8.22). VNPay gửi khi thanh toán thành công.
  if (order.payment === "COD") void sendOrderConfirmation(order.code);
  if (order.payment === "VNPAY") out.paymentInfo = { vnpay: { payUrl: await vnpayAttempt(order, ip) } };
  return out;
}

/** Mỗi URL VNPay là một giao dịch PENDING riêng (ref = vnp_TxnRef), hết hạn sau 15 phút như URL. */
async function vnpayAttempt(order, ip) {
  const now = new Date();
  const payUrl = buildPayUrl({ code: order.code, amount: order.dueNow(), ip, now });
  await openPending(order, { method: "VNPAY", ref: txnRefFor(order.code, now.getTime()), expiresAt: new Date(now.getTime() + 15 * 60_000) });
  return payUrl;
}

/* ───────────── Xem đơn (storefront) ───────────── */

/** Đơn thuộc về khách khi trùng customerId hoặc trùng email tài khoản (§6.6). */
const ownerFilter = (customer) => ({ $or: [{ "customer.customerId": customer._id }, { "customer.email": customer.email.toLowerCase() }] });

/** Cần ?key đúng hoặc token của chủ đơn; sai thì 404 (không 403) để không dò được mã đơn. */
async function loadForViewer(code, key, customer) {
  const order = await Order.findOne({ code }).select("+accessKeyHash");
  if (!order) throw notFound();
  const keyOk = key && order.accessKeyHash && crypto.timingSafeEqual(Buffer.from(sha256(key)), Buffer.from(order.accessKeyHash));
  const ownerOk = customer && (String(order.customer.customerId) === String(customer._id) || order.customer.email === customer.email.toLowerCase());
  if (!keyOk && !ownerOk) throw notFound();
  return order;
}

/** GET /orders/:code */
export const findForViewer = async (code, key, customer) => toStorefront(await loadForViewer(code, key, customer));

/** POST /orders/:code/vnpay: URL thanh toán mới cho đơn VNPay chưa trả (khách thanh toán lại). */
export async function vnpayPayUrl(code, key, customer, ip) {
  const order = await loadForViewer(code, key, customer);
  if (order.payment !== "VNPAY" || order.paid !== "UNPAID" || order.ship === "CANCELLED") {
    throw new ApiError("INVALID_TRANSITION", "Đơn hàng không cần thanh toán qua VNPay.");
  }
  if (!vnpayEnabled()) throw new ApiError("PAYMENT_UNAVAILABLE");
  return { payUrl: await vnpayAttempt(order, ip) };
}

export async function listMine(customer, query) {
  const filter = ownerFilter(customer);
  const statuses = csv(query.status).filter((s) => SHIP_STATUS.includes(s));
  if (statuses.length) filter.ship = { $in: statuses };
  const [items, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skipOf(query)).limit(query.limit),
    Order.countDocuments(filter),
  ]);
  return { items: items.map(toStorefront), total };
}

async function findMine(customer, code) {
  const order = await Order.findOne({ code, ...ownerFilter(customer) });
  if (!order) throw notFound();
  return order;
}

export const getMine = async (customer, code) => toStorefront(await findMine(customer, code));

/** Khách chỉ hủy được khi còn PENDING (§6.6). Đã thanh toán thì giữ PAID chờ nhân viên hoàn tiền. */
export async function cancelByCustomer(customer, code, reason) {
  const order = await findMine(customer, code);
  if (order.ship !== "PENDING") throw new ApiError("ORDER_NOT_CANCELLABLE");
  order.ship = "CANCELLED";
  order.cancelReason = reason;
  order.addLog(`Khách hủy đơn: ${reason}`, "Khách hàng");
  await order.save();
  await closePending(order.code, "FAILED", "Đơn đã hủy");
  return toStorefront(order);
}

/* ───────────── Admin ───────────── */

function adminFilter(query, { withShip = true } = {}) {
  const f = {};
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), "i");
    f.$or = [{ code: rx }, { "customer.name": rx }, { "customer.phone": rx }, { "customer.email": rx }];
  }
  for (const k of ["paid", "payment", "method", ...(withShip ? ["ship"] : [])]) {
    const v = csv(query[k]);
    if (v.length) f[k] = { $in: v };
  }
  const range = dateRange(query.from, query.to);
  if (range) f.createdAt = range;
  return f;
}

const SORT_FIELDS = ["createdAt", "total", "code"];

/** GET /admin/orders: kèm meta.counts cho các tab (đếm theo mọi bộ lọc trừ ship). */
export async function listAdmin(query) {
  const filter = adminFilter(query);
  const sort = parseSort(query.sort, SORT_FIELDS, { createdAt: -1 });
  const [items, total, countRows] = await Promise.all([
    Order.find(filter).sort({ ...sort, _id: -1 }).skip(skipOf(query)).limit(query.limit),
    Order.countDocuments(filter),
    Order.aggregate([{ $match: adminFilter(query, { withShip: false }) }, { $group: { _id: "$ship", n: { $sum: 1 } } }]),
  ]);
  const counts = Object.fromEntries(SHIP_STATUS.map((s) => [s, 0]));
  for (const r of countRows) counts[r._id] = r.n;
  counts.all = countRows.reduce((s, r) => s + r.n, 0);
  return { items: items.map((o) => o.toApi({ admin: true })), total, counts };
}

/** GET /admin/orders/export: CSV có BOM để Excel đọc đúng tiếng Việt. */
export async function exportCsv(query) {
  const orders = await Order.find(adminFilter(query)).sort(parseSort(query.sort, SORT_FIELDS, { createdAt: -1 })).limit(10_000);
  const cell = (v) => {
    const s = String(v ?? "");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [
    ["Mã đơn", "Ngày", "Khách hàng", "SĐT", "Tổng tiền", "Thanh toán", "Vận chuyển"],
    ...orders.map((o) => [o.code, fmtDateVN(o.createdAt), o.customer.name, o.customer.phone, o.total, PAY_LABEL[o.paid], SHIP_LABEL[o.ship]]),
  ];
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

export async function getAdmin(code) {
  const order = await Order.findOne({ code });
  if (!order) throw notFound();
  return order.toApi({ admin: true });
}

/** Tải đơn trong transaction rồi chạy `mutate`. Trả về đơn đã lưu. */
async function mutateOrder(code, mutate) {
  return withTransaction(async (session) => {
    const order = await Order.findOne({ code }, null, opts(session));
    if (!order) throw notFound();
    await mutate(order, session);
    return order;
  });
}

/**
 * POST /admin/orders/:code/status (§8.1, §8.2)
 * @returns {{ order, from, to }}
 */
export async function changeStatus(code, { ship: to, carrier, track }, staff) {
  let from;
  const order = await mutateOrder(code, async (order, session) => {
    from = order.ship;
    const flow = FLOW[order.method];
    if (to === "CANCELLED" || FINAL.includes(from) || flow[flow.indexOf(from) + 1] !== to) {
      throw new ApiError("INVALID_TRANSITION", to === "CANCELLED" ? "Dùng chức năng hủy đơn để hủy." : undefined);
    }
    if (from === "PENDING" && staff.role === "warehouse") throw new ApiError("FORBIDDEN", "Nhân viên kho không thể xác nhận đơn mới.");

    if (to === "SHIPPING") {
      if (!track) throw new ApiError("TRACKING_REQUIRED", undefined, { fields: { track: "Bắt buộc." } });
      order.carrier = carrier ?? "GHN";
      order.track = track;
    }
    order.ship = to;
    order.addLog(
      to === "PROCESSING"
        ? "Xác nhận đơn"
        : to === "SHIPPING"
          ? `Giao cho vận chuyển · ${order.carrier} ${order.track}`
          : order.method === "PICKUP"
            ? "Khách đã nhận hàng"
            : "Đánh dấu đã giao",
      staff.name,
    );
    const codDue = order.payment === "COD" && order.paid === "UNPAID";
    let autoPaid = null;
    if (to === "DELIVERED" && env.COD_AUTO_PAID && (codDue || order.paid === "DEPOSITED")) {
      const collected = codDue ? order.total : order.total - order.dueNow();
      autoPaid = { kind: kindFor(order.paid, "PAID"), amount: collected };
      order.paid = "PAID";
      order.addLog(`Xác nhận đã thu ${vnd(collected)}₫`, "Hệ thống");
    }

    const needDeduct = OUT_STATES.includes(to) && !order.stockOut;
    if (needDeduct) order.stockOut = true;
    await order.save(); // kiểm tra phiên bản trước khi động vào kho
    if (autoPaid) await recordManual(order, { ...autoPaid, by: "Hệ thống" }, session);
    if (needDeduct) await deductForOrder(order, session);
  });
  return { order: order.toApi({ admin: true }), from, to };
}

/** POST /admin/orders/:code/payment: UNPAID→DEPOSITED→PAID (chưa hủy), DEPOSITED|PAID→REFUNDED (đã hủy). */
export async function setPayment(code, paid, staff) {
  const order = await mutateOrder(code, async (order, session) => {
    const open = order.ship !== "CANCELLED";
    const deposited = order.paid === "DEPOSITED";
    let amount;
    if (paid === "DEPOSITED" && order.paid === "UNPAID" && open && order.dueNow() < order.total) {
      amount = order.dueNow();
      order.addLog(`Xác nhận đã nhận cọc ${vnd(amount)}₫`, staff.name);
    } else if (paid === "PAID" && (order.paid === "UNPAID" || deposited) && open) {
      amount = deposited ? order.total - order.dueNow() : order.total;
      order.addLog(`Xác nhận đã thu ${vnd(amount)}₫`, staff.name);
    } else if (paid === "REFUNDED" && (order.paid === "PAID" || deposited) && !open) {
      amount = deposited ? order.dueNow() : order.total;
      order.addLog(`Hoàn tiền ${vnd(amount)}₫`, staff.name);
    } else {
      throw new ApiError("INVALID_TRANSITION", "Không thể chuyển trạng thái thanh toán.");
    }
    const kind = paid === "REFUNDED" ? "REFUND" : kindFor(order.paid, paid);
    order.paid = paid;
    await order.save();
    await recordManual(order, { kind, amount, by: staff.name }, session); // giao dịch MANUAL (§8.19)
  });
  return order.toApi({ admin: true });
}

/** POST /admin/orders/:code/cancel: hủy từ mọi trạng thái chưa kết thúc; đã xuất kho thì hoàn kho. */
export async function cancelByStaff(code, reason, staff) {
  const order = await mutateOrder(code, async (order, session) => {
    if (FINAL.includes(order.ship)) throw new ApiError("INVALID_TRANSITION", "Đơn đã kết thúc, không thể hủy.");
    const needRestock = order.stockOut;
    order.ship = "CANCELLED";
    if (reason) order.cancelReason = reason;
    order.stockOut = false;
    order.addLog(`Đơn hàng đã bị hủy${reason ? ` · ${reason}` : ""}`, staff.name);
    await order.save();
    await closePending(order.code, "FAILED", "Đơn đã hủy", session);
    if (needRestock) await restockForOrder(order, session);
  });
  return order.toApi({ admin: true });
}

export async function addNote(code, note, staff) {
  const order = await mutateOrder(code, async (order) => {
    order.addLog(`Ghi chú: ${note}`, staff.name);
    await order.save();
  });
  return order.toApi({ admin: true });
}

/* ───────────── Webhook VietQR (§6.7) ───────────── */

/** Xác thực chữ ký HMAC-SHA256 (hex) của raw body. */
export function verifySignature(rawBody, signature) {
  if (!env.VIETQR_WEBHOOK_SECRET || !rawBody || !signature) return false;
  const expected = crypto.createHmac("sha256", env.VIETQR_WEBHOOK_SECRET).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature).trim().toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Ghi nhận chuyển khoản. Idempotent theo transactionId. Đơn UNPAID nhận đủ cọc / cả đơn; đơn DEPOSITED nhận phần còn lại
 * (khách chuyển nốt sau khi hàng đặt trước về, §8.20). Mỗi lần ghi kèm giao dịch thanh toán (§8.19).
 * @returns {Promise<{ duplicate?: true, result?: "PAID"|"IGNORED", reason?: string, order? }>}
 */
export async function applyBankTransfer({ transactionId, amount, addInfo }, { source = "WEBHOOK" } = {}) {
  if (await PaymentEvent.exists({ transactionId })) return { duplicate: true };
  const orderCode = addInfo.toUpperCase().match(/WEB\d+/)?.[0];
  const by = "Webhook";

  try {
    return await withTransaction(async (session) => {
      const order = orderCode ? await Order.findOne({ code: orderCode }, null, opts(session)) : null;
      let result = "IGNORED";
      let reason;
      const prev = order?.paid;
      const remainder = order && prev === "DEPOSITED" ? order.total - order.dueNow() : 0;
      if (!order) reason = "Không tìm thấy đơn";
      else if (order.ship === "CANCELLED") reason = "Đơn đã hủy";
      else if (prev === "DEPOSITED" && amount >= remainder) {
        order.paid = "PAID";
        order.addLog(`VietQR: nhận ${vnd(amount)}₫ (phần còn lại)`, by);
        result = "PAID";
      } else if (prev !== "UNPAID") reason = `Đơn đang ${prev}`;
      else if (amount < order.dueNow()) reason = `Thiếu tiền: ${amount} < ${order.dueNow()}`;
      else {
        order.paid = order.paidStateFor(amount);
        order.addLog(`VietQR: nhận ${vnd(amount)}₫`, by);
        result = "PAID"; // đã ghi nhận (đơn có thể là PAID hoặc DEPOSITED)
      }
      if (result === "PAID") {
        await order.save();
        await recordReceived(order, { method: "VIETQR", kind: kindFor(prev, order.paid), amount, bankRef: transactionId, source, by }, session);
      } else if (order) {
        // Tiền đã về nhưng đơn không nhận → giao dịch thất bại có số tiền, hiện ở đối soát
        await recordFailed(order, { method: "VIETQR", amount, bankRef: transactionId, reason, source, by }, session);
      }
      await PaymentEvent.create([{ transactionId, amount, addInfo, orderCode, result, reason }], opts(session));
      return { result, reason, order };
    });
  } catch (err) {
    if (err.code === 11000) return { duplicate: true }; // giao dịch trùng gửi đồng thời
    throw err;
  }
}

/* ───────────── VNPay: return URL + IPN (§6.5, §6.7, §8.15) ───────────── */

/**
 * Ghi nhận kết quả VNPay gửi về (dùng chung cho trang return và IPN). Idempotent theo vnp_TransactionNo.
 * @returns {Promise<{ status: "INVALID"|"NOT_FOUND"|"AMOUNT_MISMATCH"|"FAILED"|"PAID"|"ALREADY_PAID", order?, newlyPaid?: true, message?: string }>}
 */
export async function applyVnpay(query, { source = "IPN" } = {}) {
  if (!verifyParams(query)) return { status: "INVALID" };
  return vnpayResult(
    {
      code: codeFromTxnRef(query.vnp_TxnRef),
      ref: query.vnp_TxnRef,
      amount: Number(query.vnp_Amount) / 100,
      success: query.vnp_ResponseCode === "00" && query.vnp_TransactionStatus === "00",
      transactionNo: query.vnp_TransactionNo,
      bankCode: query.vnp_BankCode,
      responseCode: query.vnp_ResponseCode,
    },
    { source },
  );
}

/** Phần xử lý sau khi đã xác thực chữ ký (IPN và trang trả về dùng chung). */
export async function vnpayResult({ code, ref, amount, success, transactionNo, bankCode, responseCode }, { source = "IPN" } = {}) {
  const transactionId = `vnpay:${transactionNo}`;
  const by = "VNPay";

  const run = () =>
    withTransaction(async (session) => {
      const order = code ? await Order.findOne({ code }, null, opts(session)) : null;
      if (!order) return { status: "NOT_FOUND" };
      if (order.payment !== "VNPAY" || amount !== order.dueNow()) return { status: "AMOUNT_MISMATCH", order };
      if (!success) {
        const message = failMessage(responseCode);
        await recordFailed(order, { method: "VNPAY", ref, bankRef: transactionNo, reason: message, source, by }, session);
        return { status: "FAILED", order, message };
      }
      if (order.paid !== "UNPAID") return { status: "ALREADY_PAID", order };

      // Đơn đã hủy mà tiền vẫn về: vẫn ghi PAID để nhân viên hoàn tiền (PAID → REFUNDED chỉ cho đơn đã hủy)
      const cancelled = order.ship === "CANCELLED";
      order.paid = order.paidStateFor(amount);
      order.addLog(`VNPay: nhận ${vnd(amount)}₫ · GD ${transactionNo}${bankCode ? ` · ${bankCode}` : ""}${cancelled ? " (đơn đã hủy, cần hoàn tiền)" : ""}`, by);
      await order.save();
      await PaymentEvent.create(
        [{ provider: "vnpay", transactionId, amount, addInfo: ref, orderCode: order.code, result: "PAID", reason: cancelled ? "Đơn đã hủy" : undefined }],
        opts(session),
      );
      await recordReceived(order, { method: "VNPAY", kind: kindFor("UNPAID", order.paid), amount, bankRef: transactionNo, ref, source, by }, session);
      return { status: "PAID", order, newlyPaid: true };
    });

  try {
    const result = await run();
    // Thanh toán VNPay thành công (đơn chưa hủy) → email khách + shop, gửi nền sau khi đã lưu (§8.22)
    if (result.newlyPaid && result.order.ship !== "CANCELLED") void sendOrderConfirmation(result.order.code);
    return result;
  } catch (err) {
    // Return URL và IPN về cùng lúc: bên thua đọc lại đơn (đã PAID)
    if (err.code === 11000) return { status: "ALREADY_PAID", order: await Order.findOne({ code }) };
    throw err;
  }
}

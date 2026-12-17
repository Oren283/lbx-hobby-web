// Quản lý hàng Order / đặt trước (API.md §7.19, §8.20).
// Quy trình: mở đợt → khách đặt + cọc → xác nhận cọc → chờ NCC phát hành → nhập kho → báo khách trả nốt → giao, hoàn tất.
import { Preorder, ACTIVE_PREORDER } from "./preorder.model.js";
import { reservedBy } from "./preorder.link.js";
import { Product, currentPrice } from "../products/product.model.js";
import { Order } from "../orders/order.model.js";
import { cancelByStaff } from "../orders/order.service.js";
import { importStock } from "../inventory/inventory.service.js";
import { PaymentTransaction } from "../payments/paymentTransaction.model.js";
import { collect, refund, moneyOf } from "../payments/payment.service.js";
import { nextSeq } from "../counters/counter.service.js";
import { sendMail } from "../../config/mailer.js";
import { ApiError } from "../../utils/ApiError.js";
import { withTransaction, opts } from "../../utils/transaction.js";
import { escapeRegex, csv } from "../../utils/query.js";
import { vnd } from "../../utils/format.js";
import { escapeHtml } from "../../utils/html.js";

const notFound = () => new ApiError("NOT_FOUND", "Không tìm thấy đợt đặt trước.");
const invalid = (message) => new ApiError("INVALID_TRANSITION", message);
const fieldError = (field, message) => new ApiError("VALIDATION_ERROR", undefined, { fields: { [field]: message } });
const MANAGERS = ["owner", "manager"];
const toDate = (ymd) => new Date(`${ymd}T00:00:00+07:00`);
const ymd = (d) => (d ? new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10) : null);

async function load(id, session) {
  const c = await Preorder.findById(id, null, opts(session));
  if (!c) throw notFound();
  return c;
}

const requireRole = (staff, roles, message = "Bạn không có quyền thực hiện thao tác này.") => {
  if (!roles.includes(staff.role)) throw new ApiError("FORBIDDEN", message);
};

/** Đồng bộ trường đặt trước của sản phẩm theo đợt (§8.20). */
const setProduct = (sku, patch, session) => Product.updateOne({ sku }, { $set: patch }, opts(session));
const openProductFields = (c) => ({ isPreorder: true, deposit: c.deposit, releaseDate: ymd(c.expectedAt).slice(0, 7) });
const CLEAR_PRODUCT = { isPreorder: false, deposit: null, releaseDate: null };

/* ───────────── Số liệu ───────────── */

/** Đã thu / đã hoàn theo giao dịch của nhiều đơn (một lần truy vấn). */
async function receivedByOrder(codes) {
  const rows = await PaymentTransaction.aggregate([
    { $match: { orderCode: { $in: codes }, status: "SUCCESS" } },
    { $group: { _id: "$orderCode", received: { $sum: { $cond: [{ $eq: ["$kind", "REFUND"] }, 0, "$amountReceived"] } } } },
  ]);
  return new Map(rows.map((r) => [r._id, r.received]));
}

const impliedReceived = (o) => (o.paid === "PAID" ? o.total : o.paid === "DEPOSITED" ? o.depositDue ?? o.total : 0);

/** Đơn gắn với các đợt + tiền đã thu / còn phải thu. @returns {Map<campaignId, row[]>} */
async function ordersOf(campaignIds) {
  const orders = await Order.find({ "items.preorderId": { $in: campaignIds } }).sort({ createdAt: 1 });
  const got = await receivedByOrder(orders.map((o) => o.code));
  const out = new Map();
  for (const o of orders) {
    const received = Math.max(got.get(o.code) ?? 0, impliedReceived(o));
    for (const id of new Set(o.items.filter((x) => x.preorderId).map((x) => String(x.preorderId)))) {
      if (!campaignIds.some((c) => String(c) === id)) continue;
      const qty = o.items.filter((x) => String(x.preorderId) === id).reduce((s, x) => s + x.qty, 0);
      const row = {
        code: o.code,
        createdAt: o.createdAt,
        customer: { name: o.customer.name, phone: o.customer.phone, email: o.customer.email },
        qty,
        total: o.total,
        depositDue: o.depositDue ?? null,
        received,
        remaining: o.ship === "CANCELLED" || o.paid === "REFUNDED" ? 0 : Math.max(0, o.total - received),
        paid: o.paid,
        ship: o.ship,
      };
      out.set(id, [...(out.get(id) ?? []), row]);
    }
  }
  return out;
}

async function toApi(campaigns, { withOrders = false } = {}) {
  const ids = campaigns.map((c) => c._id);
  const [products, rowsById, reserved] = await Promise.all([
    Product.find({ sku: { $in: campaigns.map((c) => c.sku) } }).select("sku price flashSale flashPrice flashEndsAt images name"),
    ordersOf(ids),
    reservedBy(ids),
  ]);
  const bySku = new Map(products.map((p) => [p.sku, p]));
  return campaigns.map((c) => {
    const o = c.toJSON();
    const rows = rowsById.get(String(c._id)) ?? [];
    const open = rows.filter((r) => r.ship !== "CANCELLED");
    const res = reserved.get(String(c._id))?.reserved ?? 0;
    const p = bySku.get(c.sku);
    Object.assign(o, {
      expectedAt: ymd(c.expectedAt),
      price: p ? currentPrice(p) : null,
      image: c.image ?? p?.images?.[0],
      reserved: res,
      remainingSlots: c.slots > 0 ? Math.max(0, c.slots - res) : null,
      orderCount: open.length,
      depositReceived: open.reduce((s, r) => s + r.received, 0),
      remainingDue: open.reduce((s, r) => s + r.remaining, 0),
    });
    delete o.notified;
    if (withOrders) o.orders = rows.map((r) => ({ ...r, notified: c.notified.includes(r.code) }));
    return o;
  });
}

/* ───────────── Đọc ───────────── */

export async function list(query) {
  const filter = {};
  const statuses = csv(query.status);
  if (statuses.length) filter.status = { $in: statuses };
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ code: rx }, { sku: rx }, { productName: rx }];
  }
  return toApi(await Preorder.find(filter).sort({ createdAt: -1, _id: -1 }).limit(500));
}

export async function get(id) {
  return (await toApi([await load(id)], { withOrders: true }))[0];
}

/* ───────────── Mở / sửa đợt ───────────── */

/** POST /admin/preorders */
export async function create({ sku, slots, deposit, expectedAt, cancelPolicy, note }, staff) {
  const c = await withTransaction(async (session) => {
    const p = await Product.findOne({ sku }, null, opts(session));
    if (!p) throw fieldError("sku", "Sản phẩm không tồn tại.");
    if (p.status === "DISCONTINUED") throw fieldError("sku", "Sản phẩm đã ngừng bán.");
    if (deposit >= currentPrice(p)) throw fieldError("deposit", `Tiền cọc phải nhỏ hơn giá bán (${vnd(currentPrice(p))}₫).`);
    if (await Preorder.exists({ sku, status: { $in: ACTIVE_PREORDER } }).session(session ?? null)) {
      throw new ApiError("CONFLICT", "Sản phẩm đang có đợt đặt trước chưa kết thúc.");
    }
    const code = `DT${String(await nextSeq("DT", session)).padStart(4, "0")}`;
    const [doc] = await Preorder.create(
      [{ code, sku, productName: p.name, image: p.images?.[0], slots, deposit, expectedAt: toDate(expectedAt), cancelPolicy, note, createdBy: staff.name }],
      opts(session),
    );
    await setProduct(sku, openProductFields(doc), session);
    await adoptOrders(doc, session);
    return doc;
  });
  return (await toApi([c]))[0];
}

/** Đơn đặt cọc của sản phẩm làm trước khi có đợt (chưa gắn đợt, chưa kết thúc) → gắn vào đợt này. */
export async function adoptOrders(c, session) {
  await Order.updateMany(
    { ship: { $nin: ["CANCELLED", "DELIVERED"] }, items: { $elemMatch: { sku: c.sku, deposit: { $gt: 0 }, preorderId: { $exists: false } } } },
    { $set: { "items.$[x].preorderId": c._id } },
    opts(session, { arrayFilters: [{ "x.sku": c.sku, "x.deposit": { $gt: 0 }, "x.preorderId": { $exists: false } }] }),
  );
}

/** PATCH /admin/preorders/:id */
export async function update(id, patch) {
  const c = await withTransaction(async (session) => {
    const c = await load(id, session);
    if (!ACTIVE_PREORDER.includes(c.status)) throw invalid("Đợt đặt trước đã kết thúc, không sửa được.");
    if (patch.slots !== undefined && patch.slots > 0) {
      const reserved = (await reservedBy([c._id], session)).get(String(c._id))?.reserved ?? 0;
      if (patch.slots < reserved) throw fieldError("slots", `Đã có ${reserved} suất được đặt, không thể giảm xuống thấp hơn.`);
    }
    if (patch.deposit !== undefined && patch.deposit !== c.deposit) {
      if (c.status !== "OPEN") throw fieldError("deposit", "Chỉ đổi tiền cọc khi đợt đang nhận cọc.");
      const p = await Product.findOne({ sku: c.sku }, null, opts(session));
      if (p && patch.deposit >= currentPrice(p)) throw fieldError("deposit", `Tiền cọc phải nhỏ hơn giá bán (${vnd(currentPrice(p))}₫).`);
    }
    const { expectedAt, cancelPolicy, ...rest } = patch;
    c.set(rest);
    if (expectedAt) c.expectedAt = toDate(expectedAt);
    if (cancelPolicy) c.cancelPolicy = { refundPercent: c.cancelPolicy.refundPercent, note: c.cancelPolicy.note, ...cancelPolicy };
    await c.save(opts(session));
    const productPatch = { releaseDate: ymd(c.expectedAt).slice(0, 7) };
    if (c.status === "OPEN") productPatch.deposit = c.deposit;
    if (c.status !== "ARRIVED") await setProduct(c.sku, productPatch, session);
    return c;
  });
  return (await toApi([c]))[0];
}

/* ───────────── Các bước của quy trình ───────────── */

/**
 * POST /admin/preorders/:id/status: OPEN ↔ CLOSED (owner/manager), → RELEASED (owner/manager/warehouse).
 * @returns {{ campaign, action }}
 */
export async function setStatus(id, status, staff) {
  const c = await withTransaction(async (session) => {
    const c = await load(id, session);
    const now = new Date();
    if (status === "CLOSED") {
      requireRole(staff, MANAGERS);
      if (c.status !== "OPEN") throw invalid("Chỉ đóng được đợt đang nhận cọc.");
      c.set({ status, closedAt: now });
      await setProduct(c.sku, { deposit: null }, session); // ngừng nhận cọc trên website
    } else if (status === "OPEN") {
      requireRole(staff, MANAGERS);
      if (c.status !== "CLOSED") throw invalid("Chỉ mở lại được đợt đã đóng nhận cọc.");
      c.set({ status, closedAt: null });
      await setProduct(c.sku, openProductFields(c), session);
    } else {
      requireRole(staff, [...MANAGERS, "warehouse"]);
      if (!["OPEN", "CLOSED"].includes(c.status)) throw invalid("Chỉ ghi nhận phát hành khi đợt đang chờ hàng.");
      if (c.status === "OPEN") await setProduct(c.sku, { deposit: null }, session);
      c.set({ status, releasedAt: now, closedAt: c.closedAt ?? now });
    }
    await c.save(opts(session));
    return c;
  });
  return (await toApi([c]))[0];
}

/** POST /admin/preorders/:id/receive: nhập hàng về chi nhánh (phiếu PN), đợt → ARRIVED. */
export async function receive(id, { supplierId, storeId, qty, unitCost, note }, staff) {
  const r = await withTransaction(async (session) => {
    const c = await load(id, session);
    if (!["OPEN", "CLOSED", "RELEASED"].includes(c.status)) throw invalid("Đợt này đã nhận hàng hoặc đã kết thúc.");
    const imp = await importStock({ supplierId, storeId, lines: [{ sku: c.sku, qty, unitCost }], note: `Đặt trước ${c.code}${note ? ` · ${note}` : ""}` }, staff, session);
    const now = new Date();
    c.set({ status: "ARRIVED", arrivedAt: now, closedAt: c.closedAt ?? now, receiveSlip: imp.slip });
    await c.save(opts(session));
    await setProduct(c.sku, { deposit: null }, session); // hàng đã về: bán theo tồn kho
    return { c, slip: imp.slip, supplier: imp.supplier, branch: imp.branch };
  });
  return { campaign: (await toApi([r.c]))[0], slip: r.slip, supplier: r.supplier, branch: r.branch };
}

/** POST /admin/preorders/:id/notify: báo khách đã cọc trả phần còn lại (log đơn + email nếu có SMTP). */
export async function notify(id, staff) {
  const { c, mails } = await withTransaction(async (session) => {
    const c = await load(id, session);
    if (c.status !== "ARRIVED") throw invalid("Chỉ thông báo khi hàng đã về kho.");
    const orders = await Order.find({ "items.preorderId": c._id, paid: "DEPOSITED", ship: { $ne: "CANCELLED" }, code: { $nin: c.notified } }, null, opts(session));
    const mails = [];
    for (const o of orders) {
      const { received } = await moneyOf(o, session);
      const remaining = Math.max(0, o.total - received);
      o.addLog(`Hàng đặt trước đã về, vui lòng thanh toán phần còn lại ${vnd(remaining)}₫`, staff.name);
      await o.save();
      c.notified.push(o.code);
      mails.push({ to: o.customer.email, name: o.customer.name, code: o.code, remaining });
    }
    if (orders.length) c.notifiedAt = new Date();
    await c.save(opts(session));
    return { c, mails };
  });
  // Email gửi nền sau khi đã lưu (không bắt admin chờ SMTP); gửi lỗi không làm hỏng thao tác
  for (const m of mails) {
    const text = `Chào ${m.name}, sản phẩm ${c.productName} trong đơn ${m.code} đã về kho LBX HOBBY. Vui lòng thanh toán phần còn lại ${vnd(m.remaining)}₫ (chuyển khoản ghi nội dung ${m.code}) để shop giao hàng.`;
    sendMail({ to: m.to, subject: `[LBX HOBBY] Hàng đặt trước đơn ${m.code} đã về`, text, html: `<p>${escapeHtml(text)}</p>` }).catch((e) => console.warn(`⚠️  Không gửi được email báo hàng về (${m.code}):`, e.message));
  }
  return { campaign: (await toApi([c]))[0], notified: mails.length };
}

/** Đơn phải thuộc đợt này. */
async function linkedOrder(c, code) {
  const o = await Order.findOne({ code, "items.preorderId": c._id });
  if (!o) throw new ApiError("NOT_FOUND", "Đơn không thuộc đợt đặt trước này.");
  return o;
}

/** POST /admin/preorders/:id/orders/:code/confirm-deposit */
export async function confirmDeposit(id, code, staff) {
  const c = await load(id);
  const o = await linkedOrder(c, code);
  if (o.paid !== "UNPAID") throw invalid("Đơn đã ghi nhận tiền cọc.");
  return collect(code, { method: o.payment, amount: o.dueNow(), note: `Cọc đặt trước ${c.code}` }, staff);
}

/** POST /admin/preorders/:id/orders/:code/cancel: hủy đơn, hoàn cọc theo chính sách (§8.20). */
export async function cancelOrder(id, code, reason, staff) {
  const c = await load(id);
  const o = await linkedOrder(c, code);
  if (["DELIVERED", "CANCELLED"].includes(o.ship)) throw invalid("Đơn đã kết thúc, không thể hủy cọc.");
  await cancelByStaff(code, `Hủy cọc: ${reason}`, staff);

  const order = await Order.findOne({ code });
  let refunded = 0;
  if (["PAID", "DEPOSITED"].includes(order.paid)) {
    const { received, refunded: done } = await moneyOf(order);
    refunded = Math.min(received - done, Math.round(((received - done) * c.cancelPolicy.refundPercent) / 100));
    if (refunded > 0) {
      await refund({ orderCode: code, amount: refunded, method: order.payment, reason: `Hủy cọc ${c.code} · hoàn ${c.cancelPolicy.refundPercent}%` }, staff);
    } else {
      order.addLog("Không hoàn cọc theo chính sách hủy", staff.name);
      await order.save();
    }
  }
  return { order: (await Order.findOne({ code })).toApi({ admin: true }), refunded, campaign: (await toApi([c]))[0] };
}

/** POST /admin/preorders/:id/complete: hàng đã về và mọi đơn đã giao / hủy. */
export async function complete(id) {
  const c = await withTransaction(async (session) => {
    const c = await load(id, session);
    if (c.status !== "ARRIVED") throw invalid("Chỉ hoàn tất khi hàng đã về kho.");
    const open = await Order.countDocuments({ "items.preorderId": c._id, ship: { $nin: ["DELIVERED", "CANCELLED"] } }).session(session ?? null);
    if (open) throw invalid(`Còn ${open} đơn chưa giao xong.`);
    c.set({ status: "COMPLETED", completedAt: new Date() });
    await c.save(opts(session));
    await setProduct(c.sku, CLEAR_PRODUCT, session);
    return c;
  });
  return (await toApi([c]))[0];
}

/** POST /admin/preorders/:id/cancel: chỉ khi không còn đơn nào chưa hủy. */
export async function cancel(id) {
  const c = await withTransaction(async (session) => {
    const c = await load(id, session);
    if (!ACTIVE_PREORDER.includes(c.status)) throw invalid("Đợt đặt trước đã kết thúc.");
    const open = await Order.countDocuments({ "items.preorderId": c._id, ship: { $ne: "CANCELLED" } }).session(session ?? null);
    if (open) throw new ApiError("IN_USE", `Đợt còn ${open} đơn chưa hủy. Hãy hủy cọc từng đơn trước.`);
    c.set({ status: "CANCELLED" });
    await c.save(opts(session));
    await setProduct(c.sku, CLEAR_PRODUCT, session);
    return c;
  });
  return (await toApi([c]))[0];
}

// Business Service CHỈ ĐỌC cho Trợ lý AI admin (API.md §7.16). Công cụ AI chỉ gọi các hàm ở đây, không chạm model
// trực tiếp và không nhận truy vấn MongoDB tùy ý: mọi bộ lọc dựng từ tham số đã qua zod, mọi kết quả có giới hạn dòng.
// Không trả email / số điện thoại / địa chỉ khách. Tên khách chỉ nằm trong phần `view` (hiện cho nhân viên), không gửi AI.
import { Order } from "../../orders/order.model.js";
import { Product, flashActive } from "../../products/product.model.js";
import { Review } from "../../reviews/review.model.js";
import { Promo } from "../../promos/promo.model.js";
import { toAdmin as promoToAdmin } from "../../promos/promo.service.js";
import { PaymentTransaction } from "../../payments/paymentTransaction.model.js";
import { list as listPreorders } from "../../preorders/preorder.service.js";
import { AuditLog } from "../../audit/auditLog.model.js";
import { Staff } from "../../staff/staff.model.js";
import { heldBySku } from "../../inventory/inventory.service.js";
import { todayVN } from "../../dashboard/dashboard.service.js";
import { Conversation } from "../conversation.model.js";
import { ChatUsage } from "../usage.model.js";
import { ChatToolLog } from "../tools/toolLog.model.js";
import { SecurityEvent } from "../security/securityEvent.model.js";
import { today as usageDay } from "../usage.service.js";
import { ROLES, canAccess } from "../../../constants/roles.js";
import { SHIP_LABEL, PAY_LABEL } from "../../../constants/enums.js";
import { escapeRegex } from "../../../utils/query.js";
import { env } from "../../../config/env.js";

const TZ = "+07:00";
const DAY = 86_400_000;
const HOUR = 3_600_000;
const startOf = (ymd) => new Date(`${ymd}T00:00:00${TZ}`);
const ymdOf = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(d);
export const vnTime = (d) => (d ? new Date(d).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false }) : null);
const round1 = (n) => Math.round(n * 10) / 10;
const pct = (cur, prev) => (prev > 0 ? round1(((cur - prev) / prev) * 100) : null);
const NOT_CANCELLED = { ship: { $ne: "CANCELLED" } };

/** Vai trò xem được giá vốn / lợi nhuận (giá vốn nằm ở trang sản phẩm và kho). */
export const canSeeCost = (role) => canAccess(role, "products") || canAccess(role, "inventory");

/** Doanh thu, giá vốn, lợi nhuận gộp của các đơn khớp `match` (giá vốn = cost hiện tại của sản phẩm). */
async function money(match) {
  const [row] = await Order.aggregate([
    { $match: match },
    {
      $facet: {
        orders: [{ $group: { _id: null, revenue: { $sum: "$total" }, orders: { $sum: 1 }, discount: { $sum: "$discount" }, fee: { $sum: "$fee" } } }],
        items: [
          { $unwind: "$items" },
          { $lookup: { from: "products", localField: "items.sku", foreignField: "sku", as: "p" } },
          {
            $group: {
              _id: null,
              qty: { $sum: "$items.qty" },
              skus: { $addToSet: "$items.sku" },
              goods: { $sum: { $multiply: ["$items.qty", "$items.price"] } },
              cogs: { $sum: { $multiply: ["$items.qty", { $ifNull: [{ $arrayElemAt: ["$p.cost", 0] }, 0] }] } },
            },
          },
        ],
      },
    },
  ]);
  const o = row?.orders[0] ?? { revenue: 0, orders: 0, discount: 0 };
  const i = row?.items[0] ?? { qty: 0, skus: [], goods: 0, cogs: 0 };
  const net = i.goods - o.discount; // doanh thu hàng sau giảm giá, không tính phí ship
  const profit = net - i.cogs;
  return { revenue: o.revenue, orders: o.orders, qty: i.qty, skuCount: i.skus.length, profit, margin: net > 0 ? round1((profit / net) * 100) : null };
}

/* ───────────── Tổng quan ───────────── */

/** Hôm nay so với hôm qua + việc cần chú ý (theo quyền vai trò). */
export async function todaySummary(role) {
  const today = startOf(todayVN());
  const yesterday = new Date(today.getTime() - DAY);
  const tomorrow = new Date(today.getTime() + DAY);
  const cost = canSeeCost(role);
  const [t, y, confirmed, pending, lowStock, reviews, refundDue] = await Promise.all([
    money({ createdAt: { $gte: today, $lt: tomorrow }, ...NOT_CANCELLED }),
    money({ createdAt: { $gte: yesterday, $lt: today }, ...NOT_CANCELLED }),
    Order.countDocuments({ createdAt: { $gte: today, $lt: tomorrow }, ship: { $in: ["PROCESSING", "SHIPPING", "DELIVERED"] } }),
    canAccess(role, "orders") ? Order.countDocuments({ ship: "PENDING" }) : null,
    cost ? Product.countDocuments({ status: { $ne: "HIDDEN" }, $expr: { $lte: ["$stock", "$minStock"] } }) : null,
    canAccess(role, "reviews") ? Review.countDocuments({ status: "APPROVED", reply: "" }) : null,
    canAccess(role, "payments") ? Order.countDocuments({ ship: "CANCELLED", paid: { $in: ["PAID", "DEPOSITED"] } }) : null,
  ]);
  return {
    date: todayVN(),
    revenue: t.revenue,
    revenueYesterday: y.revenue,
    revenueChangePct: pct(t.revenue, y.revenue),
    orders: t.orders,
    confirmedOrders: confirmed,
    itemsSold: t.qty,
    productsSold: t.skuCount,
    ...(cost ? { grossProfit: t.profit, marginPct: t.margin } : {}),
    tasks: {
      ...(pending !== null ? { pendingOrders: pending } : {}),
      ...(lowStock !== null ? { lowStockProducts: lowStock } : {}),
      ...(reviews !== null ? { unrepliedReviews: reviews } : {}),
      ...(refundDue !== null ? { refundDueOrders: refundDue } : {}),
    },
  };
}

/** Doanh thu (và lợi nhuận gộp nếu được xem giá vốn) từng tháng, `months` tháng gần nhất tính cả tháng này. */
export async function monthly(months, role) {
  const cost = canSeeCost(role);
  const [yy, mm] = todayVN().split("-").map(Number);
  const keys = Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(yy, mm - 1 - (months - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
  const rows = await Promise.all(
    keys.map(async (key) => {
      const [y, m] = key.split("-").map(Number);
      const from = startOf(`${key}-01`);
      const next = new Date(Date.UTC(y, m, 1));
      const to = startOf(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-01`);
      const r = await money({ createdAt: { $gte: from, $lt: to }, ...NOT_CANCELLED });
      return { month: key, revenue: r.revenue, orders: r.orders, ...(cost ? { grossProfit: r.profit, marginPct: r.margin } : {}) };
    }),
  );
  const cur = rows.at(-1);
  const prev = rows.at(-2);
  return { months: rows, thisMonth: cur, changePct: prev ? pct(cur.revenue, prev.revenue) : null };
}

/** Bán chạy theo số lượng: `period` = "month" (từ đầu tháng) hoặc số ngày. */
export async function topProducts({ days, month, limit }) {
  const from = month ? startOf(`${todayVN().slice(0, 7)}-01`) : new Date(Date.now() - days * DAY);
  const rows = await Order.aggregate([
    { $match: { createdAt: { $gte: from }, ...NOT_CANCELLED } },
    { $unwind: "$items" },
    { $group: { _id: "$items.sku", name: { $first: "$items.name" }, sold: { $sum: "$items.qty" }, revenue: { $sum: { $multiply: ["$items.qty", "$items.price"] } } } },
    { $sort: { sold: -1, revenue: -1 } },
    { $limit: limit },
  ]);
  return { period: month ? "Tháng này" : `${days} ngày gần nhất`, items: rows.map((r) => ({ sku: r._id, name: r.name, sold: r.sold, revenue: r.revenue })) };
}

/* ───────────── Đơn hàng ───────────── */

const orderRow = (o) => ({
  code: o.code,
  createdAt: vnTime(o.createdAt),
  ship: SHIP_LABEL[o.ship] ?? o.ship,
  paid: PAY_LABEL[o.paid] ?? o.paid,
  payment: o.payment,
  total: o.total,
  items: o.items.slice(0, 10).map((i) => ({ sku: i.sku, name: i.name, qty: i.qty })),
});

/** Đơn gần nhất (tối đa `limit`), lọc trạng thái / thanh toán / mã. `names`: tên khách cho phần hiển thị. */
export async function recentOrders({ ship, paid, code, limit }) {
  const filter = {};
  if (ship) filter.ship = ship;
  if (paid) filter.paid = paid;
  if (code) filter.code = code;
  const [total, orders] = await Promise.all([Order.countDocuments(filter), Order.find(filter).sort({ createdAt: -1 }).limit(limit).lean()]);
  return { total, orders: orders.map(orderRow), names: Object.fromEntries(orders.map((o) => [o.code, o.customer?.name ?? ""])) };
}

/** Đơn cần ưu tiên: đã trả tiền mà chưa xác nhận, chờ xác nhận / đang xử lý quá `hours` giờ. */
export async function priorityOrders({ hours, limit }) {
  const now = Date.now();
  const old = new Date(now - hours * HOUR);
  const rows = await Order.find({
    $or: [{ ship: "PENDING", paid: { $in: ["PAID", "DEPOSITED"] } }, { ship: "PENDING", createdAt: { $lte: old } }, { ship: "PROCESSING", updatedAt: { $lte: old } }],
  })
    .sort({ createdAt: 1 })
    .limit(100)
    .lean();
  const scored = rows.map((o) => {
    const age = Math.floor((now - new Date(o.ship === "PROCESSING" ? o.updatedAt : o.createdAt).getTime()) / HOUR);
    const paidUp = ["PAID", "DEPOSITED"].includes(o.paid);
    const reason = o.ship === "PROCESSING" ? `Chưa bàn giao vận chuyển ${age} giờ` : paidUp ? `Đã thanh toán, chờ xác nhận ${age} giờ` : `Chờ xác nhận ${age} giờ`;
    return { o, age, score: age + (paidUp ? 1000 : 0) + (o.ship === "PROCESSING" ? 100 : 0), reason };
  });
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, limit);
  return {
    total: scored.length,
    orders: top.map(({ o, age, reason }) => ({ code: o.code, total: o.total, ship: SHIP_LABEL[o.ship], paid: PAY_LABEL[o.paid], waitingHours: age, reason })),
    names: Object.fromEntries(top.map(({ o }) => [o.code, o.customer?.name ?? ""])),
  };
}

/* ───────────── Kho ───────────── */

/** Sản phẩm có khả dụng (tồn − giữ cho đơn) ≤ mức tối thiểu, kèm số đề xuất nhập (tham khảo). */
export async function restock(limit) {
  const products = await Product.find({ status: { $ne: "HIDDEN" }, isPreorder: { $ne: true } }).select("sku name stock minStock").lean();
  const held = await heldBySku(products.map((p) => p.sku));
  const sold30 = new Map(
    (
      await Order.aggregate([
        { $match: { createdAt: { $gte: new Date(Date.now() - 30 * DAY) }, ...NOT_CANCELLED } },
        { $unwind: "$items" },
        { $group: { _id: "$items.sku", qty: { $sum: "$items.qty" } } },
      ])
    ).map((r) => [r._id, r.qty]),
  );
  const low = products
    .map((p) => ({ ...p, available: Math.max(0, p.stock - (held.get(p.sku) ?? 0)) }))
    .filter((p) => p.available <= p.minStock)
    .map((p) => {
      const velocity = sold30.get(p.sku) ?? 0; // bán / 30 ngày
      const target = Math.max(p.minStock * 2, Math.ceil(velocity)); // đủ ~1 tháng bán, tối thiểu gấp đôi mức tối thiểu
      return { sku: p.sku, name: p.name, available: p.available, stock: p.stock, minStock: p.minStock, sold30d: velocity, suggestImport: Math.max(1, target - p.available) };
    })
    .sort((a, b) => a.available - b.available || b.sold30d - a.sold30d);
  return { total: low.length, outOfStock: low.filter((p) => p.available === 0).length, items: low.slice(0, limit) };
}

/** Hàng tồn lâu: còn hàng mà không bán được trong `days` ngày, kèm mức giảm tối đa giữ biên lợi nhuận ≥ 10%. */
export async function slowMovers({ days, limit, withCost }) {
  const soldSkus = await Order.distinct("items.sku", { createdAt: { $gte: new Date(Date.now() - days * DAY) }, ...NOT_CANCELLED });
  const rows = await Product.find({ status: "ACTIVE", stock: { $gt: 0 }, sku: { $nin: soldSkus }, createdAt: { $lte: new Date(Date.now() - days * DAY) } })
    .select("sku name price cost stock")
    .sort({ stock: -1 })
    .limit(limit)
    .lean();
  return {
    days,
    items: rows.map((p) => {
      const margin = p.price > 0 ? round1(((p.price - p.cost) / p.price) * 100) : null;
      const maxDisc = p.price > 0 && p.cost > 0 ? Math.max(0, Math.floor((1 - p.cost / (0.9 * p.price)) * 100 / 5) * 5) : null;
      return { sku: p.sku, name: p.name, stock: p.stock, price: p.price, ...(withCost ? { marginPct: margin, maxDiscountPct: maxDisc === null ? null : Math.min(maxDisc, 30) } : {}) };
    }),
  };
}

/* ───────────── Thanh toán ───────────── */

export async function paymentsToday() {
  const today = startOf(todayVN());
  const tomorrow = new Date(today.getTime() + DAY);
  const [byMethod, failed, unpaid, refundDue] = await Promise.all([
    PaymentTransaction.aggregate([
      { $match: { status: "SUCCESS", kind: { $ne: "REFUND" }, paidAt: { $gte: today, $lt: tomorrow } } },
      { $group: { _id: "$method", amount: { $sum: "$amountReceived" }, count: { $sum: 1 } } },
      { $sort: { amount: -1 } },
    ]),
    PaymentTransaction.countDocuments({ status: "FAILED", createdAt: { $gte: today, $lt: tomorrow } }),
    Order.aggregate([{ $match: { createdAt: { $gte: today, $lt: tomorrow }, paid: "UNPAID", ...NOT_CANCELLED } }, { $group: { _id: null, amount: { $sum: "$total" }, count: { $sum: 1 } } }]),
    Order.aggregate([{ $match: { ship: "CANCELLED", paid: { $in: ["PAID", "DEPOSITED"] } } }, { $group: { _id: null, amount: { $sum: { $ifNull: ["$depositDue", "$total"] } }, count: { $sum: 1 } } }]),
  ]);
  return {
    date: todayVN(),
    received: byMethod.reduce((s, r) => s + r.amount, 0),
    transactions: byMethod.reduce((s, r) => s + r.count, 0),
    byMethod: byMethod.map((r) => ({ method: r._id, amount: r.amount, count: r.count })),
    unpaidToday: { amount: unpaid[0]?.amount ?? 0, orders: unpaid[0]?.count ?? 0 },
    failedTransactions: failed,
    refundDue: { amount: refundDue[0]?.amount ?? 0, orders: refundDue[0]?.count ?? 0 },
  };
}

/* ───────────── Đặt trước ───────────── */

const PREORDER_LABEL = { OPEN: "Đang nhận cọc", CLOSED: "Chờ hàng", RELEASED: "Sắp về", ARRIVED: "Hàng đã về" };

export async function preorderSummary(limit) {
  const campaigns = await listPreorders({ status: "OPEN,CLOSED,RELEASED,ARRIVED" });
  const waitingDeposit = await Order.countDocuments({ "items.preorderId": { $exists: true }, paid: "UNPAID", ...NOT_CANCELLED });
  return {
    campaigns: campaigns.length,
    orders: campaigns.reduce((s, c) => s + c.orderCount, 0),
    depositReceived: campaigns.reduce((s, c) => s + c.depositReceived, 0),
    remainingDue: campaigns.reduce((s, c) => s + c.remainingDue, 0),
    waitingDeposit,
    items: campaigns
      .sort((a, b) => b.reserved - a.reserved)
      .slice(0, limit)
      .map((c) => ({ code: c.code, sku: c.sku, product: c.productName, reserved: c.reserved, orders: c.orderCount, status: PREORDER_LABEL[c.status] ?? c.status, expectedAt: c.expectedAt })),
  };
}

/* ───────────── Khuyến mãi ───────────── */

const promoRow = (p) => {
  const a = promoToAdmin(p);
  const value = a.type === "PERCENT" ? `Giảm ${a.value}%` : a.type === "AMOUNT" ? `Giảm ${a.value.toLocaleString("vi-VN")}₫` : "Miễn phí ship";
  return { code: a.code, value, minOrder: a.minOrder, used: a.used, limit: a.limit || null, expiresAt: a.expiresAt, status: a.effectiveStatus, private: !a.showOnSite };
};

/** mode: active (đang chạy), top (dùng nhiều nhất), expiring (sắp hết hạn trong `days` ngày). */
export async function promos({ mode, days, limit }) {
  const all = await Promo.find().limit(500);
  const rows = all.map(promoRow);
  const live = rows.filter((r) => r.status === "ACTIVE" && (!r.limit || r.used < r.limit));
  if (mode === "top") return { mode, items: [...rows].sort((a, b) => b.used - a.used).slice(0, limit) };
  if (mode === "expiring") {
    const until = ymdOf(new Date(Date.now() + days * DAY));
    return { mode, days, items: live.filter((r) => r.expiresAt <= until).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt)).slice(0, limit) };
  }
  return { mode: "active", total: live.length, items: live.slice(0, limit) };
}

/** Hiệu quả mã giảm giá trong `days` ngày: đơn có mã vs không mã, tiền đã giảm, theo từng mã. */
export async function promoEffect(days) {
  const match = { createdAt: { $gte: new Date(Date.now() - days * DAY) }, ...NOT_CANCELLED };
  const [groups, byCode] = await Promise.all([
    Order.aggregate([
      { $match: match },
      { $group: { _id: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ["$promoCode", ""] } }, 0] }, "promo", "none"] }, orders: { $sum: 1 }, revenue: { $sum: "$total" }, discount: { $sum: "$discount" } } },
    ]),
    Order.aggregate([
      { $match: { ...match, promoCode: { $nin: [null, ""] } } },
      { $group: { _id: "$promoCode", orders: { $sum: 1 }, revenue: { $sum: "$total" }, discount: { $sum: "$discount" } } },
      { $sort: { orders: -1 } },
      { $limit: 10 },
    ]),
  ]);
  const g = (k) => groups.find((x) => x._id === k) ?? { orders: 0, revenue: 0, discount: 0 };
  const p = g("promo");
  const n = g("none");
  return {
    days,
    withPromo: { orders: p.orders, revenue: p.revenue, discount: p.discount, avgOrder: p.orders ? Math.round(p.revenue / p.orders) : 0 },
    withoutPromo: { orders: n.orders, revenue: n.revenue, avgOrder: n.orders ? Math.round(n.revenue / n.orders) : 0 },
    discountToRevenuePct: p.revenue ? round1((p.discount / p.revenue) * 100) : null,
    byCode: byCode.map((c) => ({ code: c._id, orders: c.orders, revenue: c.revenue, discount: c.discount })),
  };
}

/** Flash sale đang chạy + bán được hôm nay (đơn có giá bằng giá flash). */
export async function flashToday() {
  const products = (await Product.find({ flashSale: true, flashEndsAt: { $gt: new Date() } }).sort({ flashEndsAt: 1 }).limit(30).lean()).filter((p) => flashActive(p));
  const today = startOf(todayVN());
  const sales = products.length
    ? await Order.aggregate([
        { $match: { createdAt: { $gte: today }, ...NOT_CANCELLED, "items.sku": { $in: products.map((p) => p.sku) } } },
        { $unwind: "$items" },
        { $match: { "items.sku": { $in: products.map((p) => p.sku) } } },
        { $group: { _id: { sku: "$items.sku", price: "$items.price" }, qty: { $sum: "$items.qty" }, revenue: { $sum: { $multiply: ["$items.qty", "$items.price"] } } } },
      ])
    : [];
  const items = products.map((p) => {
    const s = sales.filter((r) => r._id.sku === p.sku && r._id.price === p.flashPrice);
    return { sku: p.sku, name: p.name, price: p.price, flashPrice: p.flashPrice, endsAt: vnTime(p.flashEndsAt), stock: p.stock, soldToday: s.reduce((a, r) => a + r.qty, 0), revenueToday: s.reduce((a, r) => a + r.revenue, 0) };
  });
  return { running: items.length, soldToday: items.reduce((a, i) => a + i.soldToday, 0), revenueToday: items.reduce((a, i) => a + i.revenueToday, 0), items };
}

/** Tính lợi nhuận khi giảm giá: theo SKU (giá + giá vốn trong DB) hoặc giá / giá vốn nhân viên đưa. */
export async function pricing({ sku, price, cost, discountPct }) {
  let name = null;
  if (sku) {
    const p = await Product.findOne({ sku }).select("sku name price cost").lean();
    if (!p) return { error: `Không có sản phẩm ${sku}.` };
    name = p.name;
    price ??= p.price;
    cost ??= p.cost;
  }
  if (!price || cost === undefined) return { error: "Cần SKU, hoặc giá bán và giá vốn." };
  const after = Math.round(price * (1 - discountPct / 100));
  const profit0 = price - cost;
  const profit1 = after - cost;
  return {
    ...(name ? { sku, name } : {}),
    price,
    cost,
    discountPct,
    priceAfter: after,
    profitBefore: profit0,
    profitAfter: profit1,
    marginBeforePct: round1((profit0 / price) * 100),
    marginAfterPct: after > 0 ? round1((profit1 / after) * 100) : null,
    breakEvenDiscountPct: round1((profit0 / price) * 100),
  };
}

/* ───────────── Đánh giá ───────────── */

/** mode: negative (1–2 sao trong `days` ngày), unreplied, lowest (sản phẩm điểm thấp nhất), overview (điểm TB + xu hướng). */
export async function reviewInsights({ mode, days, limit }) {
  const names = async (skus) => new Map((await Product.find({ sku: { $in: skus } }).select("sku name").lean()).map((p) => [p.sku, p.name]));
  if (mode === "lowest") {
    const rows = await Review.aggregate([
      { $match: { status: "APPROVED" } },
      { $group: { _id: "$sku", avg: { $avg: "$star" }, count: { $sum: 1 } } },
      { $sort: { avg: 1, count: -1 } },
      { $limit: limit },
    ]);
    const n = await names(rows.map((r) => r._id));
    return { mode, items: rows.map((r) => ({ sku: r._id, product: n.get(r._id) ?? r._id, avgStar: round1(r.avg), reviews: r.count })) };
  }
  if (mode === "overview") {
    const now = Date.now();
    const win = (from, to) => Review.aggregate([{ $match: { createdAt: { $gte: new Date(from), $lt: new Date(to) } } }, { $group: { _id: null, avg: { $avg: "$star" }, n: { $sum: 1 } } }]);
    const [cur, prev, dist] = await Promise.all([win(now - days * DAY, now + 1), win(now - 2 * days * DAY, now - days * DAY), Review.aggregate([{ $group: { _id: "$star", n: { $sum: 1 } } }])]);
    const total = dist.reduce((s, d) => s + d.n, 0);
    const avgAll = total ? dist.reduce((s, d) => s + d._id * d.n, 0) / total : 0;
    return {
      mode,
      days,
      avgStar: round1(avgAll),
      reviews: total,
      recentAvg: cur[0] ? round1(cur[0].avg) : null,
      recentCount: cur[0]?.n ?? 0,
      previousAvg: prev[0] ? round1(prev[0].avg) : null,
      distribution: [5, 4, 3, 2, 1].map((s) => ({ star: s, count: dist.find((d) => d._id === s)?.n ?? 0 })),
    };
  }
  const filter = mode === "negative" ? { star: { $lte: 2 }, createdAt: { $gte: new Date(Date.now() - days * DAY) } } : { status: "APPROVED", reply: "" };
  const reviews = await Review.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  const n = await names([...new Set(reviews.map((r) => r.sku))]);
  // Không gửi tên / email người viết; nội dung là dữ liệu do khách viết (được quét chèn chỉ dẫn ở registry)
  return { mode, total: await Review.countDocuments(filter), items: reviews.map((r) => ({ id: String(r._id), product: n.get(r.sku) ?? r.sku, star: r.star, text: r.text.slice(0, 600), replied: Boolean(r.reply), createdAt: vnTime(r.createdAt) })) };
}

/* ───────────── Nhân viên, nhật ký ───────────── */

/** Nhật ký thao tác (tối đa 30 dòng). */
export async function auditLog({ q, by, action, target, days }) {
  const filter = { t: { $gte: new Date(Date.now() - days * DAY) } };
  if (q) filter.detail = new RegExp(escapeRegex(q), "i");
  for (const [k, v] of Object.entries({ by, action, target })) if (v) filter[k] = v;
  const count = (field) => AuditLog.aggregate([{ $match: filter }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 10 }]);
  const [total, rows, byStaff, byAction] = await Promise.all([AuditLog.countDocuments(filter), AuditLog.find(filter).sort({ t: -1, _id: -1 }).limit(30).lean(), count("by"), count("action")]);
  return {
    days,
    total,
    byStaff: byStaff.map((g) => ({ name: g._id, count: g.n })),
    byAction: byAction.map((g) => ({ action: g._id, count: g.n })),
    entries: rows.map((r) => ({ time: vnTime(r.t), by: r.by, action: r.action, target: r.target, detail: r.detail })),
  };
}

/** Dấu hiệu bất thường có dữ liệu hỗ trợ trong `hours` giờ: hủy đơn / sửa giá / chỉnh kho dồn dập, thao tác ngoài giờ, cảnh báo AI. */
export async function anomalies(hours) {
  const since = new Date(Date.now() - hours * HOUR);
  const RISKY = ["Hủy đơn", "Hoàn tiền", "Kiểm kho", "Xuất kho", "Sửa sản phẩm", "Xóa sản phẩm", "Cập nhật nhân viên", "Đặt lại mật khẩu", "Hủy cọc", "Cập nhật thanh toán"];
  const [bursts, night, ai] = await Promise.all([
    AuditLog.aggregate([
      { $match: { t: { $gte: since }, action: { $in: RISKY } } },
      { $group: { _id: { by: "$by", action: "$action" }, n: { $sum: 1 } } },
      { $match: { n: { $gte: 5 } } },
      { $sort: { n: -1 } },
      { $limit: 10 },
    ]),
    AuditLog.aggregate([
      { $match: { t: { $gte: since } } },
      { $addFields: { h: { $hour: { date: "$t", timezone: TZ } } } },
      { $match: { $or: [{ h: { $gte: 23 } }, { h: { $lt: 6 } }] } },
      { $group: { _id: "$by", n: { $sum: 1 }, last: { $max: "$t" } } },
      { $sort: { n: -1 } },
      { $limit: 10 },
    ]),
    SecurityEvent.aggregate([
      { $match: { t: { $gte: since }, severity: { $in: ["high", "critical"] } } },
      { $group: { _id: { type: "$type", who: { $ifNull: ["$actorName", "khách / ẩn danh"] } }, n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: 10 },
    ]),
  ]);
  const signals = [
    ...bursts.map((b) => ({ kind: "Thao tác dồn dập", who: b._id.by, detail: `${b.n} lần "${b._id.action}" trong ${hours} giờ` })),
    ...night.map((n) => ({ kind: "Thao tác ngoài giờ (23h–6h)", who: n._id, detail: `${n.n} thao tác, gần nhất ${vnTime(n.last)}` })),
    ...ai.map((a) => ({ kind: "Cảnh báo AI", who: a._id.who, detail: `${a.n} sự kiện ${a._id.type}` })),
  ];
  return { hours, total: signals.length, signals };
}

/** Tài khoản đang bị khóa (không trả email). */
export async function lockedAccounts() {
  const rows = await Staff.find({ active: false }).select("name role updatedAt").sort({ updatedAt: -1 }).limit(50).lean();
  return { total: rows.length, items: rows.map((s) => ({ name: s.name, role: ROLES[s.role]?.label ?? s.role, since: vnTime(s.updatedAt) })) };
}

const PAGE_LABEL = {
  dashboard: "Tổng quan", orders: "Đơn hàng", products: "Sản phẩm", categories: "Danh mục", inventory: "Kho hàng", suppliers: "Nhà cung cấp",
  news: "Tin tức", customers: "Khách hàng", reviews: "Đánh giá", stores: "Cửa hàng", promos: "Khuyến mãi", staff: "Nhân viên", audit: "Nhật ký",
  chatbot: "Chatbot", payments: "Thanh toán", preorders: "Đặt trước", branchStock: "Tồn chi nhánh", profile: "Hồ sơ",
};
const ROLE_RULES = {
  owner: ["Toàn quyền, gồm quản lý nhân viên và công tắc khẩn cấp chatbot."],
  manager: ["Như chủ shop, trừ: chỉ khóa / mở khóa tài khoản bán hàng, kho, biên tập; không bật công tắc khẩn cấp."],
  sales: ["Xác nhận / hủy đơn, xác nhận thanh toán và hoàn tiền.", "Chỉ xem khuyến mãi, không tạo / sửa mã."],
  warehouse: ["Không xác nhận đơn mới; xử lý đóng gói, giao hàng, nhập kho, kiểm kho."],
  editor: ["Chỉ quản lý tin tức và cửa hàng."],
};

export function rolePermissions(role) {
  const r = ROLES[role];
  return r ? { role: r.label, pages: r.pages.map((p) => PAGE_LABEL[p] ?? p), rules: ROLE_RULES[role] ?? [] } : { error: "Không có vai trò này." };
}

/* ───────────── Chatbot (LBX Bot) ───────────── */

/** Lượt hỏi, token, chi phí ước tính (khi có đơn giá trong env), số câu bị chặn trong `days` ngày (tính cả hôm nay). */
export async function chatbotStats(days) {
  const keys = Array.from({ length: days }, (_, i) => usageDay(Date.now() - i * DAY));
  const rows = await ChatUsage.find({ day: { $in: keys } }).lean();
  const sum = (f) => rows.reduce((s, r) => s + (r[f] ?? 0), 0);
  const since = startOf(keys.at(-1));
  const conversations = await Conversation.countDocuments({ createdAt: { $gte: since } });
  const tokensIn = sum("tokensIn") + sum("adminTokensIn");
  const tokensOut = sum("tokensOut") + sum("adminTokensOut");
  const priced = env.GEMINI_PRICE_IN_USD > 0 || env.GEMINI_PRICE_OUT_USD > 0;
  const usd = (tokensIn / 1e6) * env.GEMINI_PRICE_IN_USD + (tokensOut / 1e6) * env.GEMINI_PRICE_OUT_USD;
  return {
    days,
    conversations,
    requests: sum("requests"),
    adminRequests: sum("adminRequests"),
    tokensIn,
    tokensOut,
    flagged: sum("flagged") + sum("adminFlagged"),
    blocked: sum("blocked") + sum("adminBlocked"),
    failures: sum("failures"),
    cost: priced ? { usd: Math.round(usd * 100) / 100, vnd: Math.round(usd * env.USD_VND), note: "Ước tính theo đơn giá cấu hình (GEMINI_PRICE_IN_USD / GEMINI_PRICE_OUT_USD mỗi 1 triệu token)." } : null,
  };
}

const UNANSWERED = /chưa có thông tin|không tìm thấy|chưa tìm thấy|chưa có mẫu|không có dữ liệu|không tra cứu được|gọi hotline|chưa hỗ trợ/i;
const BUDGETS = [[0, 1e6, "Dưới 1 triệu"], [1e6, 3e6, "1–3 triệu"], [3e6, 5e6, "3–5 triệu"], [5e6, 1e7, "5–10 triệu"], [1e7, Infinity, "Trên 10 triệu"]];

/** Nhu cầu khách qua LBX Bot trong `days` ngày: chủ đề (ý định), sản phẩm được hỏi, câu chưa trả lời được, ngân sách. */
export async function chatbotDemand(days, limit) {
  const since = new Date(Date.now() - days * DAY);
  const [intents, skus, convs, budgets] = await Promise.all([
    ChatToolLog.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: { c: "$conversationId", i: "$intent" } } }, { $group: { _id: "$_id.i", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: limit }]),
    Conversation.aggregate([
      { $match: { updatedAt: { $gte: since } } },
      { $unwind: "$messages" },
      { $match: { "messages.role": "assistant", "messages.at": { $gte: since } } },
      { $unwind: "$messages.skus" },
      { $group: { _id: "$messages.skus", n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: limit },
    ]),
    Conversation.find({ updatedAt: { $gte: since } }).sort({ updatedAt: -1 }).limit(300).select("messages").lean(),
    ChatToolLog.find({ createdAt: { $gte: since }, name: { $in: ["tim_san_pham", "goi_y_san_pham", "tim_theo_dac_diem"] }, "args.maxPrice": { $gt: 0 } }).select("args.maxPrice").limit(2000).lean(),
  ]);
  const names = new Map((await Product.find({ sku: { $in: skus.map((s) => s._id) } }).select("sku name").lean()).map((p) => [p.sku, p.name]));
  const unanswered = [];
  for (const c of convs) {
    c.messages.forEach((m, i) => {
      if (m.role === "assistant" && m.at >= since && UNANSWERED.test(m.content) && c.messages[i - 1]?.role === "user") unanswered.push(c.messages[i - 1].content.slice(0, 200));
    });
  }
  const buckets = BUDGETS.map(([lo, hi, label]) => ({ label, count: budgets.filter((b) => b.args.maxPrice >= lo && b.args.maxPrice < hi).length }));
  return {
    days,
    topIntents: intents.map((r) => ({ intent: r._id, conversations: r.n })),
    topProducts: skus.map((s) => ({ sku: s._id, name: names.get(s._id) ?? s._id, timesShown: s.n })),
    unanswered: { total: unanswered.length, samples: [...new Set(unanswered)].slice(0, limit) },
    budgets: { asked: budgets.length, buckets },
  };
}

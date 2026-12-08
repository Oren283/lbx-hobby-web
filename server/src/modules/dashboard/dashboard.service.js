// Tổng quan + chuông thông báo cho admin (API.md §7.2, §7.3). Ngày tính theo giờ Việt Nam.
import { Order } from "../orders/order.model.js";
import { Product } from "../products/product.model.js";
import { Review } from "../reviews/review.model.js";
import { vnd } from "../../utils/format.js";
import { canAccess } from "../../constants/roles.js";
import { Customer } from "../customers/customer.model.js";
import { PaymentEvent } from "../payments/payment.model.js";

const TZ = "+07:00";
const DAY = 24 * 3600 * 1000;

/** "YYYY-MM-DD" của hôm nay theo giờ VN. */
export const todayVN = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
const startOf = (ymd) => new Date(`${ymd}T00:00:00${TZ}`);
const ymdOf = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(d);

/** Sản phẩm sắp hết / hết hàng: status ≠ HIDDEN và stock ≤ minStock. */
const LOW_STOCK = { status: { $ne: "HIDDEN" }, $expr: { $lte: ["$stock", "$minStock"] } };

/**
 * GET /admin/dashboard?date=YYYY-MM-DD (mặc định hôm nay).
 * Doanh thu = tổng `total` của đơn không bị hủy, gom theo ngày tạo đơn.
 */
export async function dashboard(date = todayVN()) {
  const end = new Date(startOf(date).getTime() + DAY); // hết ngày `date`
  const from = new Date(end.getTime() - 14 * DAY); // 14 ngày tính tới `date`
  const window = { createdAt: { $gte: from, $lt: end }, ship: { $ne: "CANCELLED" } };

  const [byDay, pending, shipping, lowItems, lowCount, recent, top] = await Promise.all([
    Order.aggregate([
      { $match: window },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: TZ } }, revenue: { $sum: "$total" }, orders: { $sum: 1 } } },
    ]),
    Order.countDocuments({ ship: "PENDING" }),
    Order.countDocuments({ ship: "SHIPPING" }),
    Product.find(LOW_STOCK).sort({ stock: 1, name: 1 }).limit(10).select("sku name stock minStock status images").lean(),
    Product.countDocuments(LOW_STOCK),
    Order.find().sort({ createdAt: -1 }).limit(6),
    Order.aggregate([
      { $match: window },
      { $unwind: "$items" },
      { $group: { _id: "$items.sku", name: { $first: "$items.name" }, sold: { $sum: "$items.qty" }, revenue: { $sum: { $multiply: ["$items.qty", "$items.price"] } } } },
      { $sort: { sold: -1, revenue: -1 } },
      { $limit: 5 },
    ]),
  ]);

  const map = new Map(byDay.map((d) => [d._id, d]));
  const revenue14d = Array.from({ length: 14 }, (_, i) => {
    const ymd = ymdOf(new Date(from.getTime() + i * DAY + 12 * 3600 * 1000)); // giữa ngày, tránh lệch múi giờ
    return { date: ymd, revenue: map.get(ymd)?.revenue ?? 0, orders: map.get(ymd)?.orders ?? 0 };
  });
  const today = revenue14d.at(-1);

  return {
    date,
    today: { revenue: today.revenue, orders: today.orders },
    pending,
    shipping,
    lowStock: lowCount,
    lowStockItems: lowItems.map(({ sku, name, stock, minStock, images }) => ({ sku, name, stock, minStock, ...(images?.[0] ? { image: images[0] } : {}) })),
    revenue14d,
    recentOrders: recent.map((o) => o.toApi({ admin: true })),
    topProducts: top.map((t) => ({ sku: t._id, name: t.name, sold: t.sold, revenue: t.revenue })),
  };
}

/** Khách đăng ký trong số ngày này hiện ở chuông thông báo. */
const NEW_SIGNUP_DAYS = 7;

/** GET /admin/notifications: chỉ những việc vai trò này xử lý được (API.md §7.3). */
export async function notifications(role) {
  const [orders, reviews, stock, signups, payments, matched] = await Promise.all([
    canAccess(role, "orders") ? Order.find({ ship: "PENDING" }).sort({ createdAt: -1 }).limit(20).select("code customer.name").lean() : [],
    canAccess(role, "reviews") ? Review.find({ status: "PENDING" }).sort({ createdAt: -1 }).limit(20).select("user star").lean() : [],
    canAccess(role, "products") || canAccess(role, "inventory")
      ? Product.find({ status: "ACTIVE", $expr: { $lte: ["$stock", "$minStock"] } }).sort({ stock: 1 }).limit(20).select("sku name stock").lean()
      : [],
    // Khách đăng ký tài khoản trong NEW_SIGNUP_DAYS ngày gần nhất
    canAccess(role, "customers")
      ? Customer.find({ createdAt: { $gte: new Date(Date.now() - NEW_SIGNUP_DAYS * 86_400_000) } }).sort({ createdAt: -1 }).limit(20).select("name").lean()
      : [],
    // Tiền vào không khớp đơn (sai số tiền, đơn đã hủy / đã trả, không có mã) trong 7 ngày: cần xem và hoàn tiền
    canAccess(role, "orders")
      ? PaymentEvent.find({ result: "IGNORED", transferType: "in", amount: { $gt: 0 }, createdAt: { $gte: new Date(Date.now() - 7 * DAY) } })
          .sort({ createdAt: -1 })
          .limit(20)
          .select("orderCode amount reason")
          .lean()
      : [],
    // Đơn đã có chuyển khoản SePay khớp, chờ nhân viên xác nhận đã thanh toán
    canAccess(role, "orders")
      ? Order.find({ payment: "VIETQR", paid: "UNPAID", ship: { $ne: "CANCELLED" }, transfer: { $exists: true } })
          .sort({ "transfer.at": -1 })
          .limit(20)
          .select("code transfer")
          .lean()
      : [],
  ]);
  return [
    ...orders.map((o) => ({ kind: "order", key: o.code, msg: `Đơn mới ${o.code} · ${o.customer.name}`, href: `/don-hang/${o.code}` })),
    ...reviews.map((r) => ({ kind: "review", key: `r${r._id}`, msg: `Đánh giá ${r.star}★ chờ duyệt của ${r.user}`, href: "/danh-gia" })),
    ...signups.map((c) => ({ kind: "customer", key: `c${c._id}`, msg: `Khách mới đăng ký: ${c.name}`, href: "/khach-hang?tab=new" })),
    ...matched.map((o) => ({
      kind: "payment",
      key: `m${o.code}`,
      msg: `Đã nhận chuyển khoản ${vnd(o.transfer.amount)}₫ (${o.code}), chờ xác nhận`,
      href: `/don-hang/${o.code}`,
    })),
    ...payments.map((e) => ({
      kind: "payment",
      key: `p${e._id}`,
      msg: `Chuyển khoản không khớp ${vnd(e.amount)}₫${e.orderCode ? ` (${e.orderCode})` : ""}: ${e.reason}`,
      href: e.orderCode ? `/don-hang/${e.orderCode}` : "/don-hang",
    })),
    ...stock.map((p) => ({ kind: "stock", key: p.sku, msg: `${p.stock > 0 ? `Sắp hết (${p.stock})` : "Hết hàng"}: ${p.name}`, href: "/kho-hang" })),
  ];
}

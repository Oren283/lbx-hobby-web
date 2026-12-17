// Tổng quan + chuông thông báo cho admin (API.md §7.2, §7.3). Ngày tính theo giờ Việt Nam.
import { ReturnRequest } from "../returns/return.model.js";
import { Order } from "../orders/order.model.js";
import { Product } from "../products/product.model.js";
import { Review } from "../reviews/review.model.js";
import { canAccess } from "../../constants/roles.js";
import { Customer } from "../customers/customer.model.js";
import { recentAlerts } from "../chat/security/security.service.js";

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
  const [orders, reviews, stock, signups, aiAlerts, returns] = await Promise.all([
    canAccess(role, "orders") ? Order.find({ ship: "PENDING" }).sort({ createdAt: -1 }).limit(20).select("code customer.name").lean() : [],
    canAccess(role, "reviews") ? Review.find({ status: "APPROVED", reply: "" }).sort({ createdAt: -1 }).limit(20).select("user star").lean() : [],
    canAccess(role, "products") || canAccess(role, "inventory")
      ? Product.find({ status: "ACTIVE", $expr: { $lte: ["$stock", "$minStock"] } }).sort({ stock: 1 }).limit(20).select("sku name stock").lean()
      : [],
    // Khách đăng ký tài khoản trong NEW_SIGNUP_DAYS ngày gần nhất
    canAccess(role, "customers")
      ? Customer.find({ createdAt: { $gte: new Date(Date.now() - NEW_SIGNUP_DAYS * 86_400_000) } }).sort({ createdAt: -1 }).limit(20).select("name").lean()
      : [],
    // Cảnh báo bảo mật AI (high / critical trong 24 giờ) cho người quản lý chatbot
    canAccess(role, "chatbot") ? recentAlerts(10) : [],
    // Yêu cầu đổi trả chờ duyệt (§8.23)
    canAccess(role, "orders") ? ReturnRequest.find({ status: "REQUESTED" }).sort({ createdAt: -1 }).limit(20).select("code orderCode").lean() : [],
  ]);
  const AI_LABEL = { ANOMALY: "Hành vi bất thường", PROMPT_INJECTION: "Nghi tấn công prompt", TOOL_DENIED: "Gọi công cụ vượt quyền", AUTH_REVOKED: "Phiên bị thu hồi giữa chừng", OUTPUT_BLOCKED: "Chặn câu trả lời lộ prompt", KILL_SWITCH: "Công tắc khẩn cấp" };
  return [
    ...aiAlerts.map((e) => ({ kind: "security", key: `ai${e._id}`, msg: `Cảnh báo AI: ${AI_LABEL[e.type] ?? e.type}${e.actorName ? ` · ${e.actorName}` : ""}`, href: "/chatbot?tab=security" })),
    ...orders.map((o) => ({ kind: "order", key: o.code, msg: `Đơn mới ${o.code} · ${o.customer.name}`, href: `/don-hang/${o.code}` })),
    ...returns.map((r) => ({ kind: "return", key: `rt${r.code}`, msg: `Yêu cầu đổi trả ${r.code} · đơn ${r.orderCode}`, href: `/don-hang/${r.orderCode}` })),
    ...reviews.map((r) => ({ kind: "review", key: `r${r._id}`, msg: `Đánh giá ${r.star}★ chưa phản hồi của ${r.user}`, href: "/danh-gia" })),
    ...signups.map((c) => ({ kind: "customer", key: `c${c._id}`, msg: `Khách mới đăng ký: ${c.name}`, href: "/khach-hang?tab=new" })),
    ...stock.map((p) => ({ kind: "stock", key: p.sku, msg: `${p.stock > 0 ? `Sắp hết (${p.stock})` : "Hết hàng"}: ${p.name}`, href: "/kho-hang" })),
  ];
}

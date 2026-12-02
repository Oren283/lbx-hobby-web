// Khách hàng cho admin (API.md §7.9): gom đơn theo SĐT bằng aggregation, gộp với tài khoản đã đăng ký.
// Tính khi đọc (không có collection customer_stats) — đủ nhanh ở quy mô cửa hàng; nếu đơn hàng lên hàng trăm nghìn
// thì chuyển sang bảng tổng hợp cập nhật khi đơn đổi trạng thái.
import { Order } from "../orders/order.model.js";
import { Customer } from "./customer.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { csv, skipOf } from "../../utils/query.js";
import { foldText } from "../../utils/slugify.js";

/** API.md §7.9: spent ≥ 5.000.000 → VIP, ≥ 1.000.000 → Thân thiết, còn lại Mới. */
export const tierOf = (spent) => (spent >= 5_000_000 ? "VIP" : spent >= 1_000_000 ? "Thân thiết" : "Mới");

/**
 * Toàn bộ khách: một dòng cho mỗi SĐT đã đặt hàng, cộng tài khoản chưa đặt đơn nào.
 * key = SĐT; tài khoản chưa có SĐT và chưa đặt đơn dùng key = email.
 */
async function allCustomers() {
  const [groups, accounts] = await Promise.all([
    Order.aggregate([
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: "$customer.phone",
          name: { $first: "$customer.name" }, // tên / email trong đơn mới nhất
          email: { $first: "$customer.email" },
          customerIds: { $addToSet: "$customer.customerId" },
          orders: { $sum: 1 },
          spent: { $sum: { $cond: [{ $ne: ["$ship", "CANCELLED"] }, "$total", 0] } },
          lastOrderAt: { $first: "$createdAt" },
        },
      },
    ]),
    Customer.find().select("name email phone createdAt").lean(),
  ]);

  const used = new Set();
  const rows = groups.map((g) => {
    const ids = g.customerIds.filter(Boolean).map(String);
    const acc = accounts.find((a) => ids.includes(String(a._id)) || (g.email && a.email === g.email) || (a.phone && a.phone === g._id));
    if (acc) used.add(String(acc._id));
    return {
      key: g._id,
      name: acc?.name ?? g.name,
      phone: g._id,
      email: g.email || acc?.email || "",
      registered: Boolean(acc),
      registeredAt: acc?.createdAt ?? null,
      orders: g.orders,
      spent: g.spent,
      lastOrderAt: g.lastOrderAt,
      tier: tierOf(g.spent),
    };
  });
  for (const a of accounts) {
    if (used.has(String(a._id))) continue;
    rows.push({ key: a.phone || a.email, name: a.name, phone: a.phone ?? "", email: a.email, registered: true, registeredAt: a.createdAt ?? null, orders: 0, spent: 0, lastOrderAt: null, tier: "Mới" });
  }
  return rows;
}

const SORTS = {
  spent: (a, b) => a.spent - b.spent,
  orders: (a, b) => a.orders - b.orders,
  lastOrderAt: (a, b) => (a.lastOrderAt?.getTime() ?? 0) - (b.lastOrderAt?.getTime() ?? 0),
  name: (a, b) => a.name.localeCompare(b.name, "vi"),
  // Khách vãng lai (chưa có tài khoản) luôn xếp sau khi sắp theo ngày đăng ký giảm dần
  registeredAt: (a, b) => (a.registeredAt?.getTime() ?? 0) - (b.registeredAt?.getTime() ?? 0),
};

/** GET /admin/customers?q&tier&sort=-spent&page&limit */
export async function list(query) {
  let rows = await allCustomers();
  if (query.q) {
    const k = foldText(query.q);
    rows = rows.filter((c) => foldText(`${c.name} ${c.phone} ${c.email}`).includes(k));
  }
  if (query.registered !== undefined) rows = rows.filter((c) => c.registered === query.registered);
  const tiers = csv(query.tier);
  if (tiers.length) rows = rows.filter((c) => tiers.includes(c.tier));

  const sort = query.sort ?? "-spent";
  const desc = sort.startsWith("-");
  const cmp = SORTS[desc ? sort.slice(1) : sort] ?? SORTS.spent;
  rows.sort((a, b) => (desc ? cmp(b, a) : cmp(a, b)));

  const counts = Object.fromEntries(["VIP", "Thân thiết", "Mới"].map((t) => [t, rows.filter((r) => r.tier === t).length]));
  return { items: rows.slice(skipOf(query), skipOf(query) + query.limit), total: rows.length, counts };
}

/** GET /admin/customers/:key — kèm 20 đơn gần nhất. */
export async function get(key) {
  const c = (await allCustomers()).find((x) => x.key === key);
  if (!c) throw new ApiError("NOT_FOUND", "Không tìm thấy khách hàng.");
  const filter = c.phone ? { "customer.phone": c.phone } : { "customer.email": c.email };
  const recent = await Order.find(filter).sort({ createdAt: -1, _id: -1 }).limit(20);
  return { ...c, recentOrders: recent.map((o) => o.toApi({ admin: true })) };
}

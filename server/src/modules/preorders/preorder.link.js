// Gắn dòng đặt cọc của đơn vào đợt đặt trước đang mở và giữ đúng số suất (API.md §8.20).
// Tách riêng để order.service dùng được mà không phụ thuộc vòng vào preorder.service.
import mongoose from "mongoose";
import { Preorder } from "./preorder.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { opts } from "../../utils/transaction.js";

/** Số suất đã giữ của các đợt: Σ qty các dòng gắn đợt trong đơn chưa hủy. @returns {Map<string, { reserved, orders }>} */
export async function reservedBy(ids, session) {
  const rows = await mongoose.connection
    .collection("orders")
    .aggregate(
      [
        { $match: { "items.preorderId": { $in: ids }, ship: { $ne: "CANCELLED" } } },
        { $unwind: "$items" },
        { $match: { "items.preorderId": { $in: ids } } },
        { $group: { _id: "$items.preorderId", reserved: { $sum: "$items.qty" }, orders: { $addToSet: "$code" } } },
      ],
      session ? { session } : {},
    )
    .toArray();
  return new Map(rows.map((r) => [String(r._id), { reserved: r.reserved, orders: r.orders.length }]));
}

/**
 * Dòng đặt cọc (items[].deposit) của sản phẩm đang có đợt OPEN → Map sku → id đợt.
 * Hết suất → 422 OUT_OF_STOCK "Đợt đặt trước đã hết suất." (details.items như hết hàng để giỏ hàng xử lý giống nhau).
 */
export async function linkPreorders(items, session) {
  const lines = items.filter((x) => x.deposit);
  if (!lines.length) return new Map();
  const campaigns = await Preorder.find({ sku: { $in: lines.map((l) => l.sku) }, status: "OPEN" }, null, opts(session));
  if (!campaigns.length) return new Map();
  const used = await reservedBy(campaigns.map((c) => c._id), session);
  const out = new Map();
  const full = [];
  for (const c of campaigns) {
    const line = lines.find((l) => l.sku === c.sku);
    const reserved = used.get(String(c._id))?.reserved ?? 0;
    if (c.slots > 0 && reserved + line.qty > c.slots) full.push({ sku: c.sku, available: Math.max(0, c.slots - reserved) });
    out.set(c.sku, c._id);
  }
  if (full.length) throw new ApiError("OUT_OF_STOCK", "Đợt đặt trước đã hết suất.", { items: full });
  return out;
}

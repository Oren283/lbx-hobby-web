import { Review } from "./review.model.js";
import { Product } from "../products/product.model.js";
import { Order } from "../orders/order.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { csv, skipOf, escapeRegex } from "../../utils/query.js";

const notFound = () => new ApiError("NOT_FOUND", "Không tìm thấy đánh giá.");

async function activeProduct(slug) {
  const p = await Product.findOne({ slug, status: "ACTIVE" });
  if (!p) throw new ApiError("NOT_FOUND", "Không tìm thấy sản phẩm.");
  return p;
}

/** ratingAvg / ratingCount chỉ tính đánh giá APPROVED (API.md §2.1, §7.10). */
export async function recomputeRating(sku) {
  const [r] = await Review.aggregate([{ $match: { sku, status: "APPROVED" } }, { $group: { _id: null, avg: { $avg: "$star" }, n: { $sum: 1 } } }]);
  await Product.updateOne({ sku }, { $set: { ratingAvg: r ? Math.round(r.avg * 10) / 10 : 0, ratingCount: r?.n ?? 0 } });
}

/* ───────────── Storefront (§6.3) ───────────── */

/** Đánh giá đang hiển thị (APPROVED) và meta.summary. */
export async function listForProduct(slug, query) {
  const p = await activeProduct(slug);
  const filter = { sku: p.sku, status: "APPROVED" };
  const [items, total, stars] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1 }).skip(skipOf(query)).limit(query.limit),
    Review.countDocuments(filter),
    Review.aggregate([{ $match: { sku: p.sku, status: "APPROVED" } }, { $group: { _id: "$star", n: { $sum: 1 } } }]),
  ]);
  const byStar = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const s of stars) byStar[s._id] = s.n;
  const count = stars.reduce((s, x) => s + x.n, 0);
  const avg = count ? Math.round((stars.reduce((s, x) => s + x._id * x.n, 0) / count) * 10) / 10 : 0;
  return { items: items.map((r) => r.toPublic()), total, summary: { avg, count, byStar } };
}

/**
 * Ai được đánh giá (§8.25): khách có tài khoản, có đơn của mình (customerId hoặc email tài khoản) đã giao chứa sku,
 * mỗi sản phẩm một lần. Trả về đơn làm căn cứ khi được phép.
 * @returns {Promise<{ canReview: boolean, reason: "LOGIN"|"NOT_PURCHASED"|"ALREADY_REVIEWED"|null, orderCode?: string }>}
 */
async function eligibility(sku, customer) {
  if (!customer) return { canReview: false, reason: "LOGIN" };
  const owner = { $or: [{ "customer.customerId": customer._id }, { "customer.email": customer.email.toLowerCase() }] };
  const [order, mine] = await Promise.all([
    Order.findOne({ ...owner, ship: "DELIVERED", "items.sku": sku }).sort({ createdAt: -1 }).select("code").lean(),
    Review.exists({ sku, customerId: customer._id }),
  ]);
  if (mine) return { canReview: false, reason: "ALREADY_REVIEWED" };
  if (!order) return { canReview: false, reason: "NOT_PURCHASED" };
  return { canReview: true, reason: null, orderCode: order.code };
}

/** GET /products/:slug/reviews/eligibility */
export async function eligibilityFor(slug, customer) {
  const p = await activeProduct(slug);
  const { canReview, reason } = await eligibility(p.sku, customer);
  return { canReview, reason };
}

/** Chỉ khách đã mua + nhận hàng (§8.25). Tên + email lấy từ tài khoản. Hiện ngay (APPROVED), nhân viên ẩn sau nếu cần. */
export async function create(slug, body, customer) {
  const p = await activeProduct(slug);
  const e = await eligibility(p.sku, customer);
  if (e.reason === "LOGIN") throw new ApiError("UNAUTHENTICATED", "Vui lòng đăng nhập để đánh giá sản phẩm.");
  if (e.reason === "ALREADY_REVIEWED") throw new ApiError("CONFLICT", "Bạn đã đánh giá sản phẩm này.");
  if (e.reason === "NOT_PURCHASED") throw new ApiError("REVIEW_NOT_ALLOWED");
  const r = await Review.create({
    sku: p.sku,
    user: customer.name,
    email: customer.email,
    customerId: customer._id,
    star: body.star,
    text: body.text,
    verified: true,
    orderCode: e.orderCode,
  });
  await recomputeRating(r.sku);
  return r.toPublic();
}

/* ───────────── Admin (§7.10) ───────────── */

export async function listAdmin(query) {
  const filter = {};
  const statuses = csv(query.status);
  if (statuses.length) filter.status = { $in: statuses };
  if (query.star) filter.star = query.star;
  if (query.sku) filter.sku = query.sku;
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ user: rx }, { text: rx }, { sku: rx }, { email: rx }];
  }
  const [items, total, counts] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1 }).skip(skipOf(query)).limit(query.limit),
    Review.countDocuments(filter),
    Review.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const names = new Map((await Product.find({ sku: { $in: [...new Set(items.map((r) => r.sku))] } }).select("sku name").lean()).map((p) => [p.sku, p.name]));
  return {
    items: items.map((r) => r.toAdmin(names.get(r.sku))),
    total,
    counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
  };
}

/**
 * Đổi trạng thái / phản hồi. Trả về các hành động đã làm để controller ghi nhật ký.
 * @returns {{ review, actions: string[] }}
 */
export async function patch(id, { status, reply }) {
  const r = await Review.findById(id);
  if (!r) throw notFound();
  const actions = [];
  if (status !== undefined && status !== r.status) {
    r.status = status;
    actions.push(status === "HIDDEN" ? "Ẩn đánh giá" : "Hiện đánh giá");
  }
  if (reply !== undefined && reply !== r.reply) {
    r.reply = reply;
    actions.push("Phản hồi đánh giá");
  }
  await r.save();
  if (actions.some((a) => a !== "Phản hồi đánh giá")) await recomputeRating(r.sku);
  const name = (await Product.findOne({ sku: r.sku }).select("name").lean())?.name;
  return { review: r.toAdmin(name), actions };
}

export async function remove(id) {
  const r = await Review.findById(id);
  if (!r) throw notFound();
  await r.deleteOne();
  if (r.status === "APPROVED") await recomputeRating(r.sku);
  return r;
}

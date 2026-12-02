import { Review } from "./review.model.js";
import { Product } from "../products/product.model.js";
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

/** Đánh giá APPROVED (+ đánh giá PENDING của chính khách đang đăng nhập) và meta.summary. */
export async function listForProduct(slug, customer, query) {
  const p = await activeProduct(slug);
  const filter = { sku: p.sku, $or: [{ status: "APPROVED" }, ...(customer ? [{ status: "PENDING", customerId: customer._id }] : [])] };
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

/** Khách đăng nhập: tên + email lấy từ tài khoản. Khách vãng lai: bắt buộc `name`. Luôn PENDING chờ duyệt. */
export async function create(slug, body, customer) {
  const p = await activeProduct(slug);
  if (!customer && !body.name) throw new ApiError("VALIDATION_ERROR", undefined, { fields: { name: "Vui lòng nhập tên của bạn." } });
  const r = await Review.create({
    sku: p.sku,
    user: customer ? customer.name : body.name,
    email: customer?.email ?? "",
    customerId: customer?._id,
    star: body.star,
    text: body.text,
  });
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
    actions.push(status === "APPROVED" ? "Duyệt đánh giá" : status === "HIDDEN" ? "Ẩn đánh giá" : "Chuyển về chờ duyệt");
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

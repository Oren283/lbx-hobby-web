import { Post, visibleFilter } from "./post.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { slugify } from "../../utils/slugify.js";
import { csv, skipOf, escapeRegex } from "../../utils/query.js";

const notFound = () => new ApiError("NOT_FOUND", "Không tìm thấy bài viết.");
const slugTaken = () => new ApiError("CONFLICT", "Đường dẫn bài viết đã tồn tại.", { fields: { slug: "Đã tồn tại." } });

/** Bài lên lịch phải có thời điểm đăng ở tương lai (API.md §7.11). */
function assertSchedule(status, publishAt) {
  if (status === "SCHEDULED" && (!publishAt || new Date(publishAt) <= new Date())) {
    throw new ApiError("VALIDATION_ERROR", undefined, { fields: { publishAt: "Bài lên lịch cần thời điểm đăng trong tương lai." } });
  }
}

/* ───────────── Storefront ───────────── */

export async function listPublic(query) {
  const filter = visibleFilter();
  const [items, total] = await Promise.all([
    Post.find(filter).select("-body").sort({ publishAt: -1 }).skip(skipOf(query)).limit(query.limit),
    Post.countDocuments(filter),
  ]);
  return { items: items.map((p) => p.toJSON()), total };
}

export async function getPublic(slug) {
  const p = await Post.findOne({ slug, ...visibleFilter() });
  if (!p) throw notFound();
  return p.toJSON();
}

/* ───────────── Admin ───────────── */

export async function listAdmin(query) {
  const filter = {};
  const statuses = csv(query.status);
  if (statuses.length) filter.status = { $in: statuses };
  if (query.q) filter.title = new RegExp(escapeRegex(query.q), "i");
  const [items, total] = await Promise.all([
    Post.find(filter).sort({ publishAt: -1, _id: -1 }).skip(skipOf(query)).limit(query.limit),
    Post.countDocuments(filter),
  ]);
  return { items: items.map((p) => p.toJSON()), total };
}

export async function getAdmin(slug) {
  const p = await Post.findOne({ slug });
  if (!p) throw notFound();
  return p.toJSON();
}

export async function create(input, author) {
  // slugify lần nữa: cắt 60 ký tự có thể để lại "-" ở cuối, lần sửa sau sẽ bị từ chối
  const slug = input.slug || slugify(slugify(input.title).slice(0, 60));
  if (await Post.exists({ slug })) throw slugTaken();
  assertSchedule(input.status, input.publishAt);
  return Post.create({ ...input, slug, author, publishAt: input.publishAt ? new Date(input.publishAt) : new Date() });
}

export async function update(slug, patch) {
  const p = await Post.findOne({ slug });
  if (!p) throw notFound();
  if (patch.slug && patch.slug !== p.slug && (await Post.exists({ slug: patch.slug }))) throw slugTaken();
  const status = patch.status ?? p.status;
  const publishAt = patch.publishAt ?? p.publishAt;
  // Chỉ kiểm tra lịch khi đang đổi sang / sửa giờ của bài lên lịch (bài lịch cũ đã tới giờ vẫn sửa nội dung được)
  if ((patch.status === "SCHEDULED" && p.status !== "SCHEDULED") || (status === "SCHEDULED" && patch.publishAt)) assertSchedule(status, publishAt);
  p.set({ ...patch, ...(patch.publishAt ? { publishAt: new Date(patch.publishAt) } : {}) });
  await p.save();
  return p;
}

export async function remove(slug) {
  const p = await Post.findOneAndDelete({ slug });
  if (!p) throw notFound();
  return p;
}

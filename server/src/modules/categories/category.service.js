import { Category } from "./category.model.js";
import { Product } from "../products/product.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { slugify } from "../../utils/slugify.js";

/** Storefront: danh mục thấy được (bản thân và mọi tổ tiên visible), sắp theo sortOrder (API.md §6.2). */
export async function listPublic() {
  const [cats, shown] = await Promise.all([Category.find({ visible: true }).sort({ sortOrder: 1, name: 1 }), visibleSlugs()]);
  const allowed = new Set(shown);
  return cats.filter((c) => allowed.has(c.slug)).map((c) => {
    const { id, slug, name, parent, showInMenu, showOnHome, image, description } = c.toApi();
    return { id, slug, name, ...(parent ? { parent } : {}), ...(image ? { image } : {}), ...(description ? { description } : {}), showInMenu, showOnHome };
  });
}

/** Admin: tất cả danh mục kèm productCount (API.md §7.6). */
export async function listAdmin() {
  const [cats, counts] = await Promise.all([
    Category.find().sort({ sortOrder: 1, name: 1 }),
    Product.aggregate([{ $group: { _id: "$category", n: { $sum: 1 } } }]),
  ]);
  const bySlug = new Map(counts.map((c) => [c._id, c.n]));
  return cats.map((c) => c.toApi({ productCount: bySlug.get(c.slug) ?? 0 }));
}

/** Số cấp tối đa của cây danh mục (gốc = cấp 1). API.md §7.6. */
export const MAX_DEPTH = 5;

/** Toàn bộ danh mục (ít, nên đọc một lần rồi duyệt cây trong bộ nhớ). */
const loadAll = () => Category.find().select("slug name parent visible").lean();

/** Chuỗi tổ tiên từ gốc tới chính danh mục. Có chặn vòng lặp phòng dữ liệu hỏng. */
function chain(cat, byId) {
  const out = [];
  for (let c = cat; c && out.length <= MAX_DEPTH + 1; c = c.parent ? byId.get(String(c.parent)) : null) out.unshift(c);
  return out;
}

/** id của danh mục và mọi danh mục con cháu. visibleOnly: bỏ qua cả nhánh bị ẩn. */
function subtree(rootId, cats, visibleOnly = false) {
  const out = [];
  const queue = [String(rootId)];
  const seen = new Set();
  while (queue.length) {
    const id = queue.shift();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    for (const c of cats) if (String(c.parent) === id && (!visibleOnly || c.visible)) queue.push(String(c._id));
  }
  return out;
}

/** Slug của danh mục + toàn bộ danh mục con cháu (lọc sản phẩm "bao gồm danh mục con"). */
export async function slugWithChildren(slug, { visibleOnly = false } = {}) {
  const cats = await loadAll();
  const byId = new Map(cats.map((c) => [String(c._id), c]));
  const cat = cats.find((c) => c.slug === slug);
  if (!cat) return null;
  if (visibleOnly && !chain(cat, byId).every((c) => c.visible)) return null;
  return subtree(cat._id, cats, visibleOnly).map((id) => byId.get(id).slug);
}

/** Slug các danh mục storefront thấy được: bản thân và mọi tổ tiên đều visible. */
export async function visibleSlugs() {
  const cats = await loadAll();
  const byId = new Map(cats.map((c) => [String(c._id), c]));
  return cats.filter((c) => chain(c, byId).every((x) => x.visible)).map((c) => c.slug);
}

/** Đường dẫn breadcrumb [{slug,name}] từ gốc tới danh mục. */
export async function pathOf(slug) {
  const cats = await loadAll();
  const cat = cats.find((c) => c.slug === slug);
  if (!cat) return [];
  return chain(cat, new Map(cats.map((c) => [String(c._id), c]))).map(({ slug, name }) => ({ slug, name }));
}

/** Cha phải tồn tại, không phải chính nó hoặc con cháu của nó, và cây sau khi gắn không quá MAX_DEPTH cấp. */
async function assertValidParent(parentId, selfId) {
  if (!parentId) return;
  const bad = (msg) => new ApiError("VALIDATION_ERROR", undefined, { fields: { parent: msg } });
  if (selfId && String(parentId) === String(selfId)) throw bad("Danh mục không thể là cha của chính nó.");
  const cats = await loadAll();
  const byId = new Map(cats.map((c) => [String(c._id), c]));
  const parent = byId.get(String(parentId));
  if (!parent) throw bad("Danh mục cha không tồn tại.");
  const below = selfId ? subtree(selfId, cats) : [];
  if (below.includes(String(parentId))) throw bad("Không thể chọn danh mục con cháu của chính nó làm danh mục cha.");
  // Chiều cao nhánh của danh mục đang chuyển (1 = không có con)
  const height = (id) => 1 + Math.max(0, ...cats.filter((c) => String(c.parent) === id).map((c) => height(String(c._id))));
  if (chain(parent, byId).length + (selfId ? height(String(selfId)) : 1) > MAX_DEPTH) throw bad(`Danh mục tối đa ${MAX_DEPTH} cấp.`);
}

export async function create(input) {
  await assertValidParent(input.parent);
  const slug = input.slug || slugify(input.name);
  if (await Category.exists({ slug })) throw new ApiError("CONFLICT", "Slug danh mục đã tồn tại.", { fields: { slug: "Đã tồn tại." } });
  return Category.create({ ...input, slug, parent: input.parent || null, showOnHome: input.showOnHome ?? !input.parent });
}

export async function update(id, patch) {
  const cat = await Category.findById(id);
  if (!cat) throw new ApiError("NOT_FOUND");
  if (patch.parent !== undefined) await assertValidParent(patch.parent, cat._id);

  const oldSlug = cat.slug;
  if (patch.slug && patch.slug !== oldSlug && (await Category.exists({ slug: patch.slug }))) {
    throw new ApiError("CONFLICT", "Slug danh mục đã tồn tại.", { fields: { slug: "Đã tồn tại." } });
  }
  cat.set({ ...patch, ...(patch.parent !== undefined ? { parent: patch.parent || null } : {}) });
  await cat.save();

  // Đổi slug → cập nhật product.category. TODO: bọc trong transaction khi Mongo chạy replica set (API.md §8.9).
  if (cat.slug !== oldSlug) await Product.updateMany({ category: oldSlug }, { $set: { category: cat.slug } });
  return cat;
}

export async function remove(id) {
  const cat = await Category.findById(id);
  if (!cat) throw new ApiError("NOT_FOUND");
  // API.md §8.7: còn sản phẩm hoặc danh mục con → 409 IN_USE
  if ((await Product.exists({ category: cat.slug })) || (await Category.exists({ parent: cat._id }))) {
    throw new ApiError("IN_USE", "Danh mục còn sản phẩm hoặc danh mục con, không thể xóa.");
  }
  await cat.deleteOne();
  return cat;
}

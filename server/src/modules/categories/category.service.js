import { Category } from "./category.model.js";
import { Product } from "../products/product.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { slugify } from "../../utils/slugify.js";

/** Storefront: danh mục visible, sắp theo sortOrder (API.md §6.2). */
export async function listPublic() {
  const cats = await Category.find({ visible: true }).sort({ sortOrder: 1, name: 1 });
  return cats.map((c) => {
    const { id, slug, name, parent, showInMenu, image } = c.toApi();
    return { id, slug, name, ...(parent ? { parent } : {}), ...(image ? { image } : {}), showInMenu };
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

/** Slug của danh mục + toàn bộ danh mục con (lọc sản phẩm "bao gồm danh mục con"). */
export async function slugWithChildren(slug, { visibleOnly = false } = {}) {
  const filter = { slug, ...(visibleOnly ? { visible: true } : {}) };
  const cat = await Category.findOne(filter);
  if (!cat) return null;
  const children = await Category.find({ parent: cat._id, ...(visibleOnly ? { visible: true } : {}) }).select("slug");
  return [cat.slug, ...children.map((c) => c.slug)];
}

/** Đường dẫn breadcrumb [{slug,name}] từ gốc tới danh mục. */
export async function pathOf(slug) {
  const cat = await Category.findOne({ slug });
  if (!cat) return [];
  const parent = cat.parent ? await Category.findById(cat.parent) : null;
  return [...(parent ? [{ slug: parent.slug, name: parent.name }] : []), { slug: cat.slug, name: cat.name }];
}

async function assertValidParent(parentId, selfId) {
  if (!parentId) return;
  if (selfId && String(parentId) === String(selfId)) throw new ApiError("VALIDATION_ERROR", undefined, { fields: { parent: "Danh mục không thể là cha của chính nó." } });
  const parent = await Category.findById(parentId);
  if (!parent) throw new ApiError("VALIDATION_ERROR", undefined, { fields: { parent: "Danh mục cha không tồn tại." } });
  if (parent.parent) throw new ApiError("VALIDATION_ERROR", undefined, { fields: { parent: "Chỉ hỗ trợ 2 cấp danh mục." } });
  if (selfId && (await Category.exists({ parent: selfId }))) {
    throw new ApiError("VALIDATION_ERROR", undefined, { fields: { parent: "Danh mục đang có danh mục con nên không thể làm danh mục con." } });
  }
}

export async function create(input) {
  await assertValidParent(input.parent);
  const slug = input.slug || slugify(input.name);
  if (await Category.exists({ slug })) throw new ApiError("CONFLICT", "Slug danh mục đã tồn tại.", { fields: { slug: "Đã tồn tại." } });
  return Category.create({ ...input, slug, parent: input.parent || null });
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

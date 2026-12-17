import mongoose from "mongoose";
import { Product, toDbInput } from "./product.model.js";
import { Category } from "../categories/category.model.js";
import { slugWithChildren, pathOf, visibleSlugs } from "../categories/category.service.js";
import { textFilter } from "../../utils/search.js";
import { heldBySku, recordOpeningStock } from "../inventory/inventory.service.js";
import { withTransaction, opts } from "../../utils/transaction.js";
import { Store } from "../stores/store.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { slugify } from "../../utils/slugify.js";
import { csv, skipOf, parseSort } from "../../utils/query.js";
import { nextSeq } from "../counters/counter.service.js";
import { reindexLater } from "../chat/visual/imageIndex.service.js";

const SORTS = {
  newest: { createdAt: -1 },
  price_asc: { price: 1 },
  price_desc: { price: -1 },
  bestselling: { sold: -1 },
  name: { name: 1 },
};

/** Slug của các danh mục storefront thấy được (bản thân và mọi danh mục tổ tiên đều visible). */
const visibleCategorySlugs = visibleSlugs;

const searchFilter = (q) => ({ $and: [textFilter(q)] });

/** ProductPublic[] với available = stock − held (API.md §8.3). */
async function toPublicList(products) {
  const held = await heldBySku(products.map((p) => p.sku));
  return products.map((p) => p.toPublic(held.get(p.sku) ?? 0));
}

/** ProductPublic[] cho các sku đang bán, giữ thứ tự `skus` (wishlist, §6.6). */
export async function publicBySkus(skus) {
  if (!skus.length) return [];
  const items = await toPublicList(await Product.find({ sku: { $in: skus }, status: "ACTIVE" }));
  const order = new Map(skus.map((s, i) => [s, i]));
  return items.sort((a, b) => order.get(a.sku) - order.get(b.sku));
}

/** Sku không còn hàng để bán: stock ≤ held (dùng cho bộ lọc "còn hàng"). */
async function fullyHeldSkus() {
  const held = await heldBySku();
  if (!held.size) return [];
  const ps = await Product.find({ sku: { $in: [...held.keys()] } }).select("sku stock").lean();
  return ps.filter((p) => p.stock <= held.get(p.sku)).map((p) => p.sku);
}

/* ───────────── Storefront ───────────── */

/** GET /products (API.md §6.2) */
export async function listPublic(query) {
  // Sản phẩm chưa có danh mục ("" / không có trường) vẫn bán: hiện ở "tất cả", hàng mới, hàng order và tìm kiếm
  const base = { status: "ACTIVE", category: { $in: [...(await visibleCategorySlugs()), "", null] } };

  // category: slug (gồm danh mục con) hoặc giá trị đặc biệt
  const c = query.category;
  // hang-moi-ve = mọi sản phẩm, mới đăng trước (sort mặc định newest), không cần đánh dấu tay
  if (c === "hang-order") base.isPreorder = true;
  else if (c && c !== "tat-ca" && c !== "hang-moi-ve") {
    const slugs = await slugWithChildren(c, { visibleOnly: true });
    if (!slugs) throw new ApiError("NOT_FOUND", "Không tìm thấy danh mục.");
    base.category = { $in: slugs.filter((s) => base.category.$in.includes(s)) };
  }
  if (query.q) Object.assign(base, searchFilter(query.q));
  if (query.featured) base.featured = true;
  if (query.isNew) base.newArrival = true;
  if (query.preorder) base.isPreorder = true;
  // Chỉ dùng nội bộ (LBX Bot): sản phẩm đang chạy flash sale, cùng điều kiện với flashActive()
  if (query.flashOnly) Object.assign(base, { flashSale: true, flashPrice: { $gt: 0 }, flashEndsAt: { $gt: new Date() }, $expr: { $lt: ["$flashPrice", "$price"] } });
  const skus = csv(query.skus).map((s) => s.toUpperCase());
  if (skus.length) base.sku = { $in: skus.slice(0, 100) };

  // Bộ lọc của sidebar (không tính vào facets để người dùng còn thấy các lựa chọn khác)
  const filter = { ...base };
  const brands = csv(query.brand);
  if (brands.length) filter.brand = { $in: brands };
  if (query.minPrice != null || query.maxPrice != null) {
    filter.price = { ...(query.minPrice != null ? { $gte: query.minPrice } : {}), ...(query.maxPrice != null ? { $lte: query.maxPrice } : {}) };
  }
  if (query.inStock) {
    filter.stock = { $gt: 0 };
    const blocked = await fullyHeldSkus();
    if (blocked.length) filter.sku = { ...(filter.sku ?? {}), $nin: blocked };
  }

  const [items, total, brandFacet, priceFacet] = await Promise.all([
    Product.find(filter).sort({ ...SORTS[query.sort], _id: 1 }).skip(skipOf(query)).limit(query.limit),
    Product.countDocuments(filter),
    Product.aggregate([{ $match: base }, { $group: { _id: "$brand", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Product.aggregate([{ $match: base }, { $group: { _id: null, min: { $min: "$price" }, max: { $max: "$price" } } }]),
  ]);

  return {
    items: await toPublicList(items),
    total,
    facets: {
      brands: brandFacet.map((b) => ({ name: b._id, count: b.count })),
      price: { min: priceFacet[0]?.min ?? 0, max: priceFacet[0]?.max ?? 0 },
    },
  };
}

async function findActiveBySlug(slug) {
  const p = await Product.findOne({ slug, status: "ACTIVE" });
  if (!p) throw new ApiError("NOT_FOUND", "Không tìm thấy sản phẩm.");
  return p;
}

/** GET /products/:slug */
export async function getPublic(slug) {
  const p = await findActiveBySlug(slug);
  const [pub] = await toPublicList([p]);
  return { ...pub, description: p.description, categoryPath: await pathOf(p.category) };
}

/** GET /products/:slug/related: cùng danh mục gốc (cấp 1). */
export async function related(slug, limit) {
  const p = await findActiveBySlug(slug);
  if (!p.category) return []; // chưa có danh mục: không có "cùng danh mục"
  const rootSlug = (await pathOf(p.category))[0]?.slug;
  const slugs = (rootSlug && (await slugWithChildren(rootSlug, { visibleOnly: true }))) || [p.category];
  const items = await Product.find({ status: "ACTIVE", category: { $in: slugs }, _id: { $ne: p._id } }).sort({ sold: -1 }).limit(limit);
  return toPublicList(items);
}

/** GET /products/:slug/similar-price: giá trong khoảng ±60%. */
export async function similarPrice(slug, limit) {
  const p = await findActiveBySlug(slug);
  const items = await Product.find({
    status: "ACTIVE",
    _id: { $ne: p._id },
    price: { $gte: Math.floor(p.price * 0.4), $lte: Math.ceil(p.price * 1.6) },
  }).limit(limit);
  return toPublicList(items);
}

/** GET /products/:slug/availability: chưa tách tồn theo chi nhánh nên mọi cửa hàng OPEN dùng chung available. */
export async function availability(slug) {
  const p = await findActiveBySlug(slug);
  const [pub] = await toPublicList([p]);
  const stores = await Store.find({ status: "OPEN" }).sort({ province: 1, name: 1 });
  return { sku: p.sku, available: pub.available, stores: stores.map((s) => ({ storeId: String(s._id), name: s.name, available: pub.available })) };
}

/* ───────────── Admin ───────────── */

/** GET /admin/products (API.md §7.5) */
export async function listAdmin(query) {
  const filter = {};
  if (query.q) Object.assign(filter, searchFilter(query.q));
  if (query.category) {
    const slugs = await slugWithChildren(query.category);
    filter.category = { $in: slugs ?? [query.category] };
  }
  const statuses = csv(query.status);
  if (statuses.length) filter.status = { $in: statuses };

  const stock = csv(query.stock);
  if (stock.length) {
    const ors = [];
    if (stock.includes("out")) ors.push({ stock: { $lte: 0 } });
    if (stock.includes("low")) ors.push({ $expr: { $and: [{ $gt: ["$stock", 0] }, { $lte: ["$stock", "$minStock"] }] } });
    if (stock.includes("in")) ors.push({ $expr: { $gt: ["$stock", "$minStock"] } });
    if (ors.length) filter.$or = ors;
  }

  const sort = parseSort(query.sort, ["createdAt", "updatedAt", "name", "price", "stock", "sold", "sku"], { createdAt: -1 });
  const [items, total] = await Promise.all([
    Product.find(filter).sort({ ...sort, _id: 1 }).skip(skipOf(query)).limit(query.limit),
    Product.countDocuments(filter),
  ]);
  return { items: items.map((p) => p.toAdmin()), total };
}

export async function getAdmin(sku) {
  const p = await Product.findOne({ sku });
  if (!p) throw new ApiError("NOT_FOUND", "Không tìm thấy sản phẩm.");
  const held = (await heldBySku([p.sku])).get(p.sku) ?? 0;
  const recent = await mongoose.connection
    .collection("orders")
    .find({ "items.sku": p.sku }, { projection: { code: 1, createdAt: 1, ship: 1, paid: 1, "customer.name": 1, items: 1 } })
    .sort({ createdAt: -1 })
    .limit(10)
    .toArray();
  const recentOrders = recent.map((o) => ({
    code: o.code,
    createdAt: o.createdAt,
    customerName: o.customer?.name,
    ship: o.ship,
    paid: o.paid,
    qty: o.items.filter((x) => x.sku === p.sku).reduce((s, x) => s + x.qty, 0),
  }));
  return { ...p.toAdmin(), held, available: Math.max(0, p.stock - held), recentOrders };
}

/** Danh mục phải tồn tại; "" = không có danh mục (được phép). */
async function assertCategory(slug) {
  if (slug && !(await Category.exists({ slug }))) {
    throw new ApiError("VALIDATION_ERROR", undefined, { fields: { category: "Danh mục không tồn tại." } });
  }
}

/**
 * Kiểm tra flash sale trên giá trị đã gộp (API.md §8.16) và trả về flashStartsAt mới nếu đợt sale vừa bật / đổi giờ.
 * Đợt đã hết giờ để nguyên thì không báo lỗi, để còn sửa được các thông tin khác.
 * @param {object} patch input @param {object} [old] sản phẩm trước khi sửa
 */
function flashStart(patch, old = {}) {
  const pick = (k) => (patch[k] !== undefined ? patch[k] : old[k]);
  if (!pick("flashSale")) return {};
  const endsAt = pick("flashEndsAt") ? new Date(pick("flashEndsAt")) : null;
  const restarted = !old.flashSale || endsAt?.getTime() !== old.flashEndsAt?.getTime();
  const bad = (field, message) => new ApiError("VALIDATION_ERROR", message, { fields: { [field]: message } });
  if (!pick("flashPrice")) throw bad("flashPrice", "Vui lòng nhập giá flash sale.");
  if (!endsAt) throw bad("flashEndsAt", "Vui lòng chọn giờ kết thúc flash sale.");
  if (restarted && endsAt <= new Date()) throw bad("flashEndsAt", "Giờ kết thúc flash sale phải ở tương lai.");
  if (endsAt > new Date() && pick("flashPrice") >= pick("price")) throw bad("flashPrice", "Giá flash sale phải nhỏ hơn giá bán.");
  return restarted ? { flashStartsAt: new Date() } : {};
}

/** Mã tự sinh SP0001, SP0002…; bỏ qua số đã bị mã nhập tay chiếm. */
async function autoSku() {
  let sku;
  do sku = `SP${String(await nextSeq("SP")).padStart(4, "0")}`;
  while (await Product.exists({ sku }));
  return sku;
}

/** @param {string} by tên nhân viên, ghi vào phiếu tồn đầu kỳ */
export async function create(input, by) {
  await assertCategory(input.category);
  if (input.sku && (await Product.exists({ sku: input.sku }))) throw new ApiError("CONFLICT", "Mã SKU đã tồn tại.", { fields: { sku: "Đã tồn tại." } });

  if (!input.sku) input = { ...input, sku: await autoSku() };
  input = { ...input, category: input.category ?? "" };

  // API.md §2.1: slug = slugify(name).slice(0,80) + "-" + sku
  const slug = input.slug || slugify(`${slugify(input.name).slice(0, 80)}-${input.sku}`);
  if (await Product.exists({ slug })) throw new ApiError("CONFLICT", "Slug đã tồn tại.", { fields: { slug: "Đã tồn tại." } });

  const flash = flashStart(input);
  // Tồn đầu kỳ ghi thành phiếu KK để thẻ kho khớp với tồn (§7.5)
  return withTransaction(async (session) => {
    const [p] = await Product.create([{ ...toDbInput(input), ...flash, slug, stock: input.stock ?? 0 }], opts(session));
    await recordOpeningStock(p, by, session);
    return p;
  }).then((p) => {
    reindexLater([p.sku]); // tìm bằng ảnh: index ảnh sản phẩm mới trong nền (API.md §2.25)
    return p;
  });
}

export async function update(sku, patch) {
  const p = await Product.findOne({ sku });
  if (!p) throw new ApiError("NOT_FOUND", "Không tìm thấy sản phẩm.");
  if (patch.category !== undefined) await assertCategory(patch.category);
  if (patch.slug && patch.slug !== p.slug && (await Product.exists({ slug: patch.slug }))) {
    throw new ApiError("CONFLICT", "Slug đã tồn tại.", { fields: { slug: "Đã tồn tại." } });
  }
  // Kiểm tra lại oldPrice > price với giá trị sau khi gộp
  const price = patch.price ?? p.price;
  const oldPrice = patch.oldPrice !== undefined ? patch.oldPrice : p.oldPrice;
  if (oldPrice != null && oldPrice <= price) {
    throw new ApiError("VALIDATION_ERROR", undefined, { fields: { oldPrice: "Giá gốc phải lớn hơn giá bán (để trống nếu không giảm giá)." } });
  }
  const deposit = patch.deposit !== undefined ? patch.deposit : p.deposit;
  if (deposit != null && deposit >= price) {
    throw new ApiError("VALIDATION_ERROR", undefined, { fields: { deposit: "Tiền cọc phải nhỏ hơn giá bán." } });
  }
  p.set({ ...toDbInput(patch), ...flashStart(patch, p.toObject()) });
  await p.save();
  if (patch.images !== undefined || patch.status !== undefined) reindexLater([p.sku]); // ảnh / trạng thái đổi → index lại
  return p;
}

export async function bulkStatus(skus, status) {
  const r = await Product.updateMany({ sku: { $in: skus } }, { $set: { status } });
  reindexLater(skus);
  return { updated: r.modifiedCount };
}

/** API.md §8.7: đã có trong đơn hàng → DISCONTINUED, chưa có → xóa hẳn. */
export async function removeMany(skus) {
  const orders = mongoose.connection.collection("orders");
  const referenced = new Set(await orders.distinct("items.sku", { "items.sku": { $in: skus } }));
  const existing = await Product.find({ sku: { $in: skus } }).select("sku");
  const deleted = [];
  const discontinued = [];
  for (const { sku } of existing) (referenced.has(sku) ? discontinued : deleted).push(sku);

  await Promise.all([
    deleted.length && Product.deleteMany({ sku: { $in: deleted } }),
    // Tồn theo chi nhánh của sản phẩm đã xóa hẳn (để không chặn xóa cửa hàng, §8.21)
    deleted.length && mongoose.connection.collection("branch_stocks").deleteMany({ sku: { $in: deleted } }),
    discontinued.length && Product.updateMany({ sku: { $in: discontinued } }, { $set: { status: "DISCONTINUED" } }),
  ]);
  reindexLater(skus); // xóa vector ảnh của sản phẩm không còn bán
  return { deleted, discontinued };
}

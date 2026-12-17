import { z } from "zod";
import { PRODUCT_STATUS } from "../../constants/enums.js";
import { paginationSchema } from "../../utils/query.js";

const bool = z.enum(["true", "false"]).transform((v) => v === "true");
const sku = z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,40}$/, { error: "SKU chỉ gồm chữ, số, dấu gạch ngang." });

/* ───── Storefront, API.md §6.2 ───── */
export const slugParams = z.object({ slug: z.string().min(1) });

export const publicListQuery = z.object({
  ...paginationSchema,
  category: z.string().optional(),
  q: z.string().trim().max(100).optional(),
  brand: z.string().optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  inStock: bool.optional(),
  featured: bool.optional(),
  isNew: bool.optional(),
  preorder: bool.optional(), // chỉ hàng đặt trước, kết hợp được với category
  skus: z.string().optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "bestselling", "name"]).default("newest"),
});

export const limitQuery = z.object({ limit: z.coerce.number().int().min(1).max(20).default(4) });

/* ───── Admin, API.md §7.5 ───── */
export const skuParams = z.object({ sku });

export const adminListQuery = z.object({
  ...paginationSchema,
  q: z.string().trim().max(100).optional(),
  category: z.string().optional(),
  status: z.string().optional(), // ACTIVE,HIDDEN
  stock: z.string().optional(), // in,low,out
  sort: z.string().optional(),
});

const productInput = z.object({
  sku: sku.optional(), // để trống khi tạo → server tự sinh (SP0001…)
  name: z.string().trim().min(1, { error: "Vui lòng nhập tên sản phẩm." }).max(300),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  brand: z.string().trim().min(1, { error: "Vui lòng nhập thương hiệu." }).max(100),
  category: z.string().trim().toLowerCase().max(80).optional(), // "" / bỏ trống = chưa có danh mục
  price: z.number().int().positive({ error: "Giá phải lớn hơn 0." }),
  oldPrice: z.number().int().positive().nullable().optional(),
  flashSale: z.boolean().optional(),
  flashPrice: z.number().int().positive().nullable().optional(),
  flashEndsAt: z.iso.datetime({ offset: true }).nullable().optional(),
  cost: z.number().int().min(0, { error: "Giá vốn không được âm." }),
  minStock: z.number().int().min(0).optional(),
  status: z.enum(PRODUCT_STATUS),
  isNew: z.boolean().optional(),
  featured: z.boolean().optional(),
  isPreorder: z.boolean().optional(),
  deposit: z.number().int().positive({ error: "Tiền cọc phải lớn hơn 0." }).nullable().optional(),
  releaseDate: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: "Tháng phát hành có dạng YYYY-MM." }).nullable().optional(),
  images: z.array(z.url()).max(20).optional(),
  description: z.string().max(50_000).optional(),
  features: z.array(z.string().trim().min(1).max(1000, { error: "Mỗi ý tối đa 1000 ký tự." })).max(100, { error: "Tối đa 100 ý." }).optional(),
  specs: z
    .array(z.object({ label: z.string().trim().min(1, { error: "Thiếu tên đặc điểm." }).max(100, { error: "Tên đặc điểm tối đa 100 ký tự." }), value: z.string().trim().min(1, { error: "Thiếu giá trị đặc điểm." }).max(1000, { error: "Giá trị đặc điểm tối đa 1000 ký tự." }) }))
    .max(100, { error: "Tối đa 100 đặc điểm." })
    .optional(),
  stock: z.number().int().min(0).optional(), // chỉ khi tạo (tồn đầu kỳ)
});

const oldPriceRule = (d) => d.oldPrice == null || d.price == null || d.oldPrice > d.price;
const oldPriceErr = { error: "Giá gốc phải lớn hơn giá bán (để trống nếu không giảm giá).", path: ["oldPrice"] };

const depositRule = (d) => d.deposit == null || d.price == null || d.deposit < d.price;
const depositErr = { error: "Tiền cọc phải nhỏ hơn giá bán.", path: ["deposit"] };

export const createBody = productInput.refine(oldPriceRule, oldPriceErr).refine(depositRule, depositErr);

// PATCH: không cho đổi sku, không cho sửa stock (chỉ qua nghiệp vụ kho, §7.7)
export const updateBody = productInput.omit({ sku: true, stock: true }).partial().refine(oldPriceRule, oldPriceErr).refine(depositRule, depositErr);

export const bulkStatusBody = z.object({ skus: z.array(sku).min(1).max(500), status: z.enum(PRODUCT_STATUS) });
export const bulkDeleteBody = z.object({ skus: z.array(sku).min(1).max(500) });

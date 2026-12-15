import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, { error: "Mã danh mục không hợp lệ." });
const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: "Slug chỉ gồm chữ thường, số và dấu gạch ngang." });

// API.md §7.6
export const idParams = z.object({ id: objectId });

export const createBody = z.object({
  name: z.string().trim().min(1, { error: "Vui lòng nhập tên danh mục." }).max(120),
  slug: slug.optional(),
  parent: objectId.nullable().optional(),
  visible: z.boolean().default(true),
  showInMenu: z.boolean().default(true),
  showOnHome: z.boolean().optional(), // bỏ trống: gốc = true, con = false
  sortOrder: z.number().int().optional(),
  description: z.string().trim().max(5000, { error: "Mô tả tối đa 5000 ký tự." }).optional(), // "" = bỏ mô tả
  image: z.union([z.literal(""), z.url({ error: "Ảnh danh mục không hợp lệ." })]).optional(), // "" = bỏ ảnh
});

export const updateBody = createBody.partial().extend({
  visible: z.boolean().optional(),
  showInMenu: z.boolean().optional(),
});

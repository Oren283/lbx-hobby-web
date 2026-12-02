import { z } from "zod";
import { POST_STATUS } from "../../constants/enums.js";
import { paginationSchema } from "../../utils/query.js";

// API.md §6.4, §7.11
const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: "Đường dẫn chỉ gồm chữ thường, số và dấu gạch ngang." }).max(120);

export const slugParams = z.object({ slug: z.string().min(1).max(200) });
export const publicListQuery = z.object({ ...paginationSchema });
export const adminListQuery = z.object({
  ...paginationSchema,
  status: z.string().optional(),
  q: z.string().trim().max(100).optional(),
});

const fields = {
  title: z.string().trim().min(1, { error: "Vui lòng nhập tiêu đề." }).max(300),
  slug: slug.optional(),
  excerpt: z.string().trim().max(500).optional().default(""),
  body: z.array(z.string().trim().max(20_000)).max(200).optional().default([]),
  cover: z.union([z.literal(""), z.url()]).optional(),
  status: z.enum(POST_STATUS).default("DRAFT"),
  publishAt: z.iso.datetime({ offset: true }).optional(),
};

export const createBody = z.object(fields);
export const updateBody = z.object({
  title: fields.title.optional(),
  slug: fields.slug,
  excerpt: z.string().trim().max(500).optional(),
  body: z.array(z.string().trim().max(20_000)).max(200).optional(),
  cover: fields.cover,
  status: z.enum(POST_STATUS).optional(),
  publishAt: fields.publishAt,
});

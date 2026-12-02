import { z } from "zod";
import { REVIEW_STATUS } from "../../constants/enums.js";
import { paginationSchema } from "../../utils/query.js";

// API.md §6.3, §7.10
export const slugParams = z.object({ slug: z.string().min(1) });
export const idParams = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, { error: "Mã đánh giá không hợp lệ." }) });

export const publicListQuery = z.object({ ...paginationSchema });

export const createBody = z.object({
  star: z.number().int().min(1, { error: "Vui lòng chọn số sao." }).max(5),
  text: z.string().trim().min(1, { error: "Vui lòng nhập nội dung đánh giá." }).max(2000),
  name: z.string().trim().max(100).optional(), // bắt buộc với khách vãng lai, kiểm tra ở service
});

export const adminListQuery = z.object({
  ...paginationSchema,
  status: z.string().optional(), // PENDING,APPROVED
  star: z.coerce.number().int().min(1).max(5).optional(),
  sku: z.string().trim().toUpperCase().optional(),
  q: z.string().trim().max(100).optional(),
});

export const patchBody = z
  .object({ status: z.enum(REVIEW_STATUS).optional(), reply: z.string().trim().max(2000).optional() })
  .refine((b) => b.status !== undefined || b.reply !== undefined, { error: "Không có gì để cập nhật." });

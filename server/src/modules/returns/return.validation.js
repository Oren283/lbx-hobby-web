import { z } from "zod";
import { RETURN_STATUS, RETURN_REASON, RETURN_RESOLUTION } from "../../constants/enums.js";
import { paginationSchema } from "../../utils/query.js";

// API.md §6.7b, §7.4
export const createBody = z.object({
  items: z
    .array(z.object({ sku: z.string().trim().toUpperCase().min(1), qty: z.number().int().min(1, { error: "Số lượng phải ≥ 1." }).max(999) }))
    .min(1, { error: "Chọn ít nhất 1 sản phẩm cần đổi trả." })
    .max(50),
  reason: z.enum(RETURN_REASON, { error: "Vui lòng chọn lý do đổi trả." }),
  resolution: z.enum(RETURN_RESOLUTION, { error: "Vui lòng chọn hình thức xử lý." }),
  note: z.string().trim().max(1000, { error: "Mô tả tối đa 1000 ký tự." }).optional().default(""),
});

export const codeParams = z.object({ code: z.string().trim().toUpperCase().regex(/^DT\d+$/, { error: "Mã đổi trả không hợp lệ." }) });

export const adminListQuery = z.object({
  ...paginationSchema,
  status: z.string().optional(),
  orderCode: z.string().trim().toUpperCase().max(30).optional(),
  q: z.string().trim().max(100).optional(),
});

export const statusBody = z.object({
  status: z.enum(RETURN_STATUS.filter((s) => s !== "REQUESTED")),
  note: z.string().trim().max(500).optional().default(""),
  restock: z.boolean().optional().default(true),
  refundAmount: z.number().int().min(1).optional(),
});

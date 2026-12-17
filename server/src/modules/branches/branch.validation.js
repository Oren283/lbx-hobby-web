import { z } from "zod";
import { paginationSchema } from "../../utils/query.js";
import { objectId } from "../inventory/inventory.validation.js";

// API.md §7.20
const sku = z.string().trim().toUpperCase().min(1, { error: "Vui lòng chọn sản phẩm." });
const isoDate = z.iso.date().or(z.iso.datetime());
const storeId = objectId("Vui lòng chọn chi nhánh.");

const lines = z
  .array(z.object({ sku, qty: z.number().int().min(1, { error: "Số lượng phải ≥ 1." }).max(100_000) }))
  .min(1, { error: "Phiếu cần ít nhất 1 dòng." })
  .max(200)
  .superRefine((lines, ctx) => {
    const seen = new Set();
    lines.forEach((l, i) => {
      if (seen.has(l.sku)) ctx.addIssue({ code: "custom", path: [i, "sku"], message: "Sản phẩm bị trùng trong phiếu." });
      seen.add(l.sku);
    });
  });

export const matrixQuery = z.object({ ...paginationSchema, q: z.string().trim().max(100).optional() });

export const transferBody = z
  .object({ fromStoreId: storeId, toStoreId: storeId, lines, note: z.string().trim().max(300).optional().default("") })
  .refine((b) => b.fromStoreId !== b.toStoreId, { path: ["toStoreId"], error: "Chi nhánh nhận phải khác chi nhánh chuyển." });

export const transfersQuery = z.object({
  ...paginationSchema,
  q: z.string().trim().max(50).optional(),
  storeId: storeId.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});

export const exportBody = z.object({
  storeId,
  lines,
  reason: z.string().trim().min(1, { error: "Vui lòng nhập lý do xuất kho." }).max(300),
});

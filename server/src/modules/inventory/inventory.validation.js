import { z } from "zod";
import { STOCK_DIR, STOCK_MOVE_TYPE } from "../../constants/enums.js";
import { paginationSchema } from "../../utils/query.js";

// API.md §7.7
const sku = z.string().trim().toUpperCase().min(1, { error: "Vui lòng chọn sản phẩm." });
const isoDate = z.iso.date().or(z.iso.datetime());
export const objectId = (error) => z.string().regex(/^[a-f\d]{24}$/i, { error });
const storeId = objectId("Chi nhánh không hợp lệ.");

export const inventoryQuery = z.object({
  ...paginationSchema,
  q: z.string().trim().max(100).optional(),
  sort: z.string().optional(),
});

export const movesQuery = z.object({
  ...paginationSchema,
  sku: sku.optional(),
  storeId: storeId.optional(),
  q: z.string().trim().max(50).optional(),
  dir: z.string().optional().refine((s) => !s || s.split(",").every((x) => STOCK_DIR.includes(x)), { error: "dir không hợp lệ." }),
  type: z.string().optional().refine((s) => !s || s.split(",").every((x) => STOCK_MOVE_TYPE.includes(x)), { error: "type không hợp lệ." }),
  from: isoDate.optional(),
  to: isoDate.optional(),
});

export const importBody = z.object({
  supplierId: z.string().regex(/^[a-f\d]{24}$/i, { error: "Vui lòng chọn nhà cung cấp." }),
  storeId: storeId.optional(), // không gửi = chi nhánh mặc định (§8.21)
  lines: z
    .array(
      z.object({
        sku,
        qty: z.number().int().min(1, { error: "Số lượng phải ≥ 1." }).max(100_000),
        unitCost: z.number().int().min(0, { error: "Giá nhập không được âm." }),
      }),
    )
    .min(1, { error: "Phiếu nhập cần ít nhất 1 dòng." })
    .max(200)
    .superRefine((lines, ctx) => {
      const seen = new Set();
      lines.forEach((l, i) => {
        if (seen.has(l.sku)) ctx.addIssue({ code: "custom", path: [i, "sku"], message: "Sản phẩm bị trùng trong phiếu." });
        seen.add(l.sku);
      });
    }),
  note: z.string().trim().max(300).optional().default(""),
});

export const adjustmentBody = z.object({
  sku,
  storeId: storeId.optional(),
  actual: z.number().int().min(0, { error: "Số lượng thực tế không được âm." }).max(1_000_000),
  note: z.string().trim().max(300).optional().default(""),
});

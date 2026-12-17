import { z } from "zod";
import { PREORDER_STATUS } from "../../constants/enums.js";
import { objectId } from "../inventory/inventory.validation.js";

// API.md §7.19
const policy = z.object({
  refundPercent: z.number().int().min(0, { error: "Tỷ lệ hoàn cọc từ 0 đến 100%." }).max(100, { error: "Tỷ lệ hoàn cọc từ 0 đến 100%." }),
  note: z.string().trim().max(500).optional().default(""),
});
const fields = {
  slots: z.number().int().min(0, { error: "Số suất không được âm." }).max(100_000),
  deposit: z.number().int().min(1, { error: "Tiền cọc phải lớn hơn 0." }),
  expectedAt: z.iso.date({ error: "Ngày dự kiến hàng về không hợp lệ." }),
  cancelPolicy: policy,
  note: z.string().trim().max(500),
};

export const idParams = z.object({ id: objectId("Mã đợt đặt trước không hợp lệ.") });
export const orderParams = idParams.extend({ code: z.string().trim().toUpperCase().regex(/^WEB\d+$/, { error: "Mã đơn không hợp lệ." }) });

export const listQuery = z.object({
  status: z.string().optional().refine((s) => !s || s.split(",").every((x) => PREORDER_STATUS.includes(x)), { error: "status không hợp lệ." }),
  q: z.string().trim().max(100).optional(),
});

export const createBody = z.object({
  sku: z.string().trim().toUpperCase().min(1, { error: "Vui lòng chọn sản phẩm." }),
  ...fields,
  slots: fields.slots.default(0),
  cancelPolicy: policy.default({ refundPercent: 0, note: "" }),
  note: fields.note.optional().default(""),
});
export const updateBody = z.object({ ...fields, cancelPolicy: policy.partial() }).partial();

export const statusBody = z.object({ status: z.enum(["OPEN", "CLOSED", "RELEASED"]) });

export const receiveBody = z.object({
  supplierId: objectId("Vui lòng chọn nhà cung cấp."),
  storeId: objectId("Chi nhánh không hợp lệ.").optional(),
  qty: z.number().int().min(1, { error: "Số lượng phải ≥ 1." }).max(100_000),
  unitCost: z.number().int().min(0, { error: "Giá nhập không được âm." }),
  note: z.string().trim().max(300).optional().default(""),
});

export const cancelOrderBody = z.object({ reason: z.string().trim().min(1, { error: "Vui lòng nhập lý do hủy." }).max(200) });

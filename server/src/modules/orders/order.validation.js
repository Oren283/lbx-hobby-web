import { z } from "zod";
import { SHIP_STATUS, PAY_STATUS, PAYMENT_METHOD, DELIVERY_METHOD, CARRIERS } from "../../constants/enums.js";
import { paginationSchema } from "../../utils/query.js";
import { email, phone } from "../auth/auth.validation.js";

const sku = z.string().trim().toUpperCase().min(1);
const qty = z.number().int().min(1, { error: "Số lượng phải ≥ 1." }).max(999);
const objectId = z.string().regex(/^[a-f\d]{24}$/i, { error: "Mã không hợp lệ." });

export const codeParams = z.object({ code: z.string().trim().toUpperCase().regex(/^WEB\d+$/, { error: "Mã đơn không hợp lệ." }) });

/* ───── Checkout, API.md §6.5 ───── */

export const quoteBody = z.object({
  items: z.array(z.object({ sku, qty })).min(1, { error: "Giỏ hàng trống." }).max(50),
  method: z.enum(DELIVERY_METHOD).default("SHIP"),
  province: z.string().trim().max(100).optional().default(""),
  promoCode: z.string().trim().max(40).optional().nullable(),
});

export const createBody = z
  .object({
    items: z.array(z.object({ sku, qty, price: z.number().int().min(0).optional() })).min(1, { error: "Giỏ hàng trống." }).max(50),
    customer: z.object({
      name: z.string().trim().min(1, { error: "Vui lòng nhập họ tên." }).max(100),
      phone,
      email,
    }),
    method: z.enum(DELIVERY_METHOD),
    province: z.string().trim().max(100).optional().default(""),
    address: z.string().trim().max(300).optional().default(""),
    storeId: objectId.nullable().optional(),
    payment: z.enum(PAYMENT_METHOD),
    promoCode: z.string().trim().max(40).optional().nullable(),
    note: z.string().trim().max(500, { error: "Ghi chú tối đa 500 ký tự." }).optional().default(""),
  })
  .superRefine((d, ctx) => {
    if (d.method === "SHIP") {
      if (!d.province) ctx.addIssue({ code: "custom", path: ["province"], message: "Vui lòng chọn tỉnh/thành." });
      if (!d.address) ctx.addIssue({ code: "custom", path: ["address"], message: "Vui lòng nhập địa chỉ giao hàng." });
    }
    if (d.method === "PICKUP" && !d.storeId) ctx.addIssue({ code: "custom", path: ["storeId"], message: "Vui lòng chọn cửa hàng nhận hàng." });
  });

export const viewQuery = z.object({ key: z.string().max(100).optional() });

export const lookupBody = z.object({
  code: z.string().trim().toUpperCase().regex(/^WEB\d+$/, { error: "Mã đơn không hợp lệ (vd. WEB13532)." }),
  contact: z.string().trim().min(5, { error: "Vui lòng nhập số điện thoại hoặc email đặt hàng." }).max(120),
});

/* ───── Khách hàng, API.md §6.6 ───── */

export const myListQuery = z.object({ ...paginationSchema, status: z.string().optional() });
export const customerCancelBody = z.object({ reason: z.string().trim().min(1, { error: "Vui lòng nhập lý do hủy." }).max(200) });

/* ───── Admin, API.md §7.4 ───── */

const isoDate = z.iso.date().or(z.iso.datetime());
export const adminListQuery = z.object({
  ...paginationSchema,
  q: z.string().trim().max(100).optional(),
  ship: z.string().optional(),
  paid: z.string().optional(),
  payment: z.string().optional(),
  method: z.string().optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  sort: z.string().optional(),
});
export const exportQuery = adminListQuery.omit({ page: true, limit: true });

export const statusBody = z.object({
  ship: z.enum(SHIP_STATUS),
  carrier: z.enum(CARRIERS).optional(),
  track: z.string().trim().max(60).optional(),
});
export const paymentBody = z.object({ paid: z.enum(PAY_STATUS.filter((s) => s !== "UNPAID")) });
export const staffCancelBody = z.object({ reason: z.string().trim().max(200).optional() });
export const noteBody = z.object({ note: z.string().trim().min(1, { error: "Vui lòng nhập ghi chú." }).max(500) });

/* ───── Webhook, API.md §6.7 ───── */

export const webhookBody = z.object({
  transactionId: z.string().trim().min(1).max(100),
  amount: z.number().int().min(0),
  addInfo: z.string().max(500),
});

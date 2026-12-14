import { z } from "zod";
import { PROMO_TYPE, PROMO_STATUS } from "../../constants/enums.js";

// API.md §7.13
export const codeParams = z.object({ code: z.string().trim().toUpperCase().min(1).max(40) });
export const listQuery = z.object({ status: z.string().optional(), q: z.string().trim().max(40).optional() });

const fields = {
  type: z.enum(PROMO_TYPE),
  value: z.number().int().min(0),
  minOrder: z.number().int().min(0, { error: "Đơn tối thiểu không được âm." }),
  limit: z.number().int().min(0, { error: "Giới hạn lượt không được âm." }),
  expiresAt: z.iso.date({ error: "Hạn dùng không hợp lệ (YYYY-MM-DD)." }), // hiệu lực tới 23:59:59 giờ VN ngày này
  status: z.enum(PROMO_STATUS),
  showOnSite: z.boolean().optional(),
};

export const createBody = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,40}$/, { error: "Mã chỉ gồm chữ, số, gạch ngang (2–40 ký tự)." }),
  ...fields,
  minOrder: fields.minOrder.default(0),
  limit: fields.limit.default(0),
  status: fields.status.default("ACTIVE"),
});
export const updateBody = z.object(fields).partial(); // không cho đổi code

/** PERCENT 1–100, AMOUNT > 0, FREESHIP = 0. Kiểm tra trên giá trị đã gộp (cả khi PATCH một phần). */
export function valueError(type, value) {
  if (type === "PERCENT" && (value < 1 || value > 100)) return "Phần trăm giảm phải từ 1 đến 100.";
  if (type === "AMOUNT" && value <= 0) return "Số tiền giảm phải lớn hơn 0.";
  if (type === "FREESHIP" && value !== 0) return "Mã miễn phí vận chuyển có giá trị 0.";
  return null;
}

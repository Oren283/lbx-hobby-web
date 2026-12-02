import { z } from "zod";
import { SUPPLIER_STATUS } from "../../constants/enums.js";

// API.md §7.8
export const idParams = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, { error: "Mã nhà cung cấp không hợp lệ." }) });

export const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.string().optional(), // ACTIVE,INACTIVE
});

export const createBody = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,20}$/, { error: "Mã chỉ gồm chữ, số, gạch ngang." }).optional(),
  name: z.string().trim().min(1, { error: "Vui lòng nhập tên nhà cung cấp." }).max(200),
  contact: z.string().trim().max(100).optional().default(""),
  // Nhà cung cấp nước ngoài: cho phép +86…, khoảng trắng
  phone: z.string().trim().max(30).regex(/^[+\d\s().-]*$/, { error: "Số điện thoại không hợp lệ." }).optional().default(""),
  email: z.union([z.literal(""), z.email({ error: "Email không hợp lệ." })]).optional().default(""),
  address: z.string().trim().max(300).optional().default(""),
  status: z.enum(SUPPLIER_STATUS).default("ACTIVE"),
});

export const updateBody = z.object({
  code: createBody.shape.code,
  name: createBody.shape.name.optional(),
  contact: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(30).regex(/^[+\d\s().-]*$/, { error: "Số điện thoại không hợp lệ." }).optional(),
  email: z.union([z.literal(""), z.email({ error: "Email không hợp lệ." })]).optional(),
  address: z.string().trim().max(300).optional(),
  status: z.enum(SUPPLIER_STATUS).optional(),
});

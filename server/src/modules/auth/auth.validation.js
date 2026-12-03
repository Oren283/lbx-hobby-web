import { z } from "zod";

// API.md §6.1
export const email = z.string().trim().toLowerCase().pipe(z.email({ error: "Email không hợp lệ." }));
export const password = z.string().min(8, { error: "Mật khẩu tối thiểu 8 ký tự." }).max(128);
export const phone = z.string().trim().regex(/^0\d{9,10}$/, { error: "Số điện thoại không hợp lệ." });
export const name = z.string().trim().min(1, { error: "Vui lòng nhập họ tên." }).max(100);

export const registerBody = z.object({
  name,
  email,
  phone: phone.optional().or(z.literal("").transform(() => undefined)),
  password,
});

export const loginBody = z.object({
  email,
  password: z.string().min(1, { error: "Vui lòng nhập mật khẩu." }),
});

export const forgotBody = z.object({ email });

export const verifyCodeBody = z.object({
  email,
  code: z.string().trim().regex(/^\d{6}$/, { error: "Mã xác thực gồm 6 chữ số." }),
});

export const resetBody = z.object({
  email,
  resetToken: z.string().min(1, { error: "Thiếu phiên đặt lại mật khẩu." }).max(200),
  newPassword: password,
});

export const googleBody = z.object({
  idToken: z.string().min(1, { error: "Thiếu mã đăng nhập Google." }).max(4096),
});

export const updateProfileBody = z.object({
  name: name.optional(),
  phone: phone.optional().or(z.literal("")),
});

export const changePasswordBody = z.object({
  currentPassword: z.string().optional().default(""), // bỏ trống được khi tài khoản Google chưa có mật khẩu
  newPassword: password,
});

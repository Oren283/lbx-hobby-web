// Quản lý nhân viên (API.md §7.14). Nhân viên không bao giờ bị xóa, chỉ khóa (active = false).
import { z } from "zod";
import { Staff } from "./staff.model.js";
import { ROLE_KEYS } from "../../constants/roles.js";
import { ApiError } from "../../utils/ApiError.js";
import { revokeAll } from "../auth/session.service.js";
import { email, password, name } from "../auth/auth.validation.js";

const phone = z.string().trim().max(30).regex(/^[+\d\s().-]*$/, { error: "Số điện thoại không hợp lệ." });
export const idParams = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, { error: "Mã nhân viên không hợp lệ." }) });
export const createBody = z.object({
  name,
  email,
  phone: phone.optional().default(""),
  role: z.enum(ROLE_KEYS),
  active: z.boolean().default(true),
  password,
});
export const updateBody = z.object({ name: name.optional(), phone: phone.optional(), role: z.enum(ROLE_KEYS).optional(), active: z.boolean().optional() });
export const resetBody = z.object({ password });

const notFound = () => new ApiError("NOT_FOUND", "Không tìm thấy nhân viên.");

export const list = async () => (await Staff.find().sort({ createdAt: 1 })).map((s) => s.toJSON());

export async function create(input) {
  if (await Staff.exists({ email: input.email })) throw new ApiError("CONFLICT", "Email đã được dùng cho nhân viên khác.", { fields: { email: "Đã tồn tại." } });
  const { password: pw, ...rest } = input;
  const s = new Staff(rest);
  await s.setPassword(pw);
  await s.save();
  return s;
}

/**
 * Quản lý chỉ được khóa / mở khóa nhân viên cấp dưới (không đụng Chủ shop, Quản lý).
 * Ràng buộc: không tự khóa / tự đổi vai trò; owner đang hoạt động cuối cùng không bị hạ quyền hoặc khóa.
 * Khóa tài khoản → thu hồi mọi phiên (API.md §3).
 */
export async function update(id, patch, me) {
  const s = await Staff.findById(id);
  if (!s) throw notFound();
  const self = String(s._id) === String(me._id);
  if (me.role !== "owner") {
    if (Object.keys(patch).some((k) => k !== "active")) throw new ApiError("FORBIDDEN", "Bạn chỉ được khóa hoặc mở khóa tài khoản.");
    if (["owner", "manager"].includes(s.role)) throw new ApiError("FORBIDDEN", "Chỉ Chủ shop được khóa tài khoản này.");
  }
  if (self && patch.active === false) throw new ApiError("CONFLICT", "Bạn không thể tự khóa tài khoản của mình.");
  if (self && patch.role && patch.role !== s.role) throw new ApiError("CONFLICT", "Bạn không thể tự đổi vai trò của mình.");

  const losesOwner = s.role === "owner" && s.active && ((patch.role && patch.role !== "owner") || patch.active === false);
  if (losesOwner && (await Staff.countDocuments({ role: "owner", active: true })) <= 1) {
    throw new ApiError("CONFLICT", "Cần ít nhất một Chủ shop đang hoạt động.");
  }
  const wasActive = s.active;
  s.set(patch);
  await s.save();
  if (wasActive && !s.active) await revokeAll("staff", s._id);
  return s;
}

/** Đặt lại mật khẩu → thu hồi mọi phiên của nhân viên đó. */
export async function resetPassword(id, pw) {
  const s = await Staff.findById(id);
  if (!s) throw notFound();
  await s.setPassword(pw);
  await s.save();
  await revokeAll("staff", s._id);
  return s;
}

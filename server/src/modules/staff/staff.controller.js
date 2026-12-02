// Đăng nhập nhân viên + hồ sơ (API.md §7.1). Realm "staff", cookie lbx_adm_rt.
import { Staff } from "./staff.model.js";
import { ROLES } from "../../constants/roles.js";
import { ApiError } from "../../utils/ApiError.js";
import { ok, noContent } from "../../utils/response.js";
import { REALMS } from "../../utils/tokens.js";
import { startSession, rotateSession, endSession, revokeAll, revokeCurrent } from "../auth/session.service.js";
import { audit } from "../audit/audit.service.js";

/** Staff & { pages, impersonatedBy? } (API.md §7.1). */
const withPages = (staff, impersonator) => ({
  ...staff.toJSON(),
  pages: ROLES[staff.role].pages,
  ...(impersonator ? { impersonatedBy: { id: String(impersonator._id), name: impersonator.name } } : {}),
});

export async function login(req, res) {
  const { email, password } = req.body;
  const staff = await Staff.findOne({ email }).select("+passwordHash");
  if (!staff || !(await staff.checkPassword(password))) throw new ApiError("INVALID_CREDENTIALS");
  if (!staff.active) throw new ApiError("ACCOUNT_DISABLED");

  staff.lastLoginAt = new Date();
  await staff.save();
  const accessToken = await startSession(req, res, "staff", staff);

  req.staff = staff;
  await audit(req, "Đăng nhập", "Tài khoản", staff.email);
  ok(res, { accessToken, user: withPages(staff) });
}

export async function refresh(req, res) {
  const { userId, impersonatorId } = await rotateSession(req, "staff");
  const staff = await Staff.findById(userId);
  if (!staff) throw new ApiError("UNAUTHENTICATED");
  if (!staff.active) throw new ApiError("ACCOUNT_DISABLED");

  // Giữ phiên "đăng nhập thay" qua lần tải lại trang, nếu owner gốc vẫn hợp lệ
  let impersonator;
  if (impersonatorId) {
    impersonator = await Staff.findById(impersonatorId);
    if (!impersonator || !impersonator.active || impersonator.role !== "owner") throw new ApiError("UNAUTHENTICATED");
  }
  const accessToken = await startSession(req, res, "staff", staff, { impersonatorId: impersonator?._id });
  ok(res, { accessToken, user: withPages(staff, impersonator) });
}

/**
 * POST /admin/auth/impersonate (chỉ owner): đăng nhập thay một nhân viên khác để xem/thao tác như họ.
 * Phiên mới thay cho phiên hiện tại; nhật ký ghi "Tên NV (qua Tên owner)". Thoát bằng /unimpersonate.
 */
export async function impersonate(req, res) {
  const target = await Staff.findById(req.body.staffId);
  if (!target) throw new ApiError("NOT_FOUND", "Không tìm thấy nhân viên.");
  if (String(target._id) === String(req.staff._id)) throw new ApiError("CONFLICT", "Bạn đang đăng nhập bằng tài khoản này.");
  if (!target.active) throw new ApiError("CONFLICT", "Tài khoản này đang bị khóa.");

  await audit(req, "Đăng nhập thay", "Tài khoản", `${target.name} · ${ROLES[target.role].label}`);
  await revokeCurrent(req, "staff");
  const accessToken = await startSession(req, res, "staff", target, { impersonatorId: req.staff._id });
  ok(res, { accessToken, user: withPages(target, req.staff) });
}

/** POST /admin/auth/unimpersonate: kết thúc đăng nhập thay, quay về tài khoản owner. */
export async function unimpersonate(req, res) {
  if (!req.impersonator) throw new ApiError("BAD_REQUEST", "Bạn không ở chế độ đăng nhập thay.");
  const owner = req.impersonator;
  await revokeCurrent(req, "staff");
  const accessToken = await startSession(req, res, "staff", owner);
  req.staff = owner;
  req.impersonator = undefined;
  await audit(req, "Thoát đăng nhập thay", "Tài khoản", owner.email);
  ok(res, { accessToken, user: withPages(owner) });
}

export async function logout(req, res) {
  await endSession(req, res, "staff");
  await audit(req, "Đăng xuất", "Tài khoản", req.staff.email);
  noContent(res);
}

export function getMe(req, res) {
  ok(res, withPages(req.staff, req.impersonator));
}

export async function updateMe(req, res) {
  const { name, phone } = req.body;
  if (name !== undefined) req.staff.name = name;
  if (phone !== undefined) req.staff.phone = phone;
  await req.staff.save();
  await audit(req, "Cập nhật hồ sơ", "Tài khoản", req.staff.email);
  ok(res, withPages(req.staff, req.impersonator));
}

export async function changePassword(req, res) {
  // Không đổi mật khẩu của người khác qua đăng nhập thay (dùng "Đặt lại mật khẩu" ở trang Nhân viên)
  if (req.impersonator) throw new ApiError("FORBIDDEN", "Không thể đổi mật khẩu khi đang đăng nhập thay.");
  const staff = await Staff.findById(req.staff._id).select("+passwordHash");
  if (!(await staff.checkPassword(req.body.currentPassword))) throw new ApiError("INVALID_CREDENTIALS", "Mật khẩu hiện tại không đúng.");

  await staff.setPassword(req.body.newPassword);
  await staff.save();
  await revokeAll("staff", staff._id, req.cookies?.[REALMS.staff.cookie]);
  await audit(req, "Đổi mật khẩu", "Tài khoản", staff.email);
  noContent(res);
}

export function getRoles(_req, res) {
  ok(res, ROLES);
}

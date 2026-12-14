// Đăng nhập nhân viên + hồ sơ (API.md §7.1). Realm "staff", cookie lbx_adm_rt.
import { Staff } from "./staff.model.js";
import { ROLES } from "../../constants/roles.js";
import { ApiError } from "../../utils/ApiError.js";
import { ok, noContent } from "../../utils/response.js";
import { REALMS } from "../../utils/tokens.js";
import { startSession, rotateSession, endSession, revokeAll } from "../auth/session.service.js";
import { audit } from "../audit/audit.service.js";

/** Staff & { pages } (API.md §7.1). */
const withPages = (staff) => ({ ...staff.toJSON(), pages: ROLES[staff.role].pages });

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
  const { userId } = await rotateSession(req, "staff");
  const staff = await Staff.findById(userId);
  if (!staff) throw new ApiError("UNAUTHENTICATED");
  if (!staff.active) throw new ApiError("ACCOUNT_DISABLED");

  const accessToken = await startSession(req, res, "staff", staff);
  ok(res, { accessToken, user: withPages(staff) });
}

export async function logout(req, res) {
  await endSession(req, res, "staff");
  await audit(req, "Đăng xuất", "Tài khoản", req.staff.email);
  noContent(res);
}

export function getMe(req, res) {
  ok(res, withPages(req.staff));
}

export async function updateMe(req, res) {
  const { name, phone } = req.body;
  if (name !== undefined) req.staff.name = name;
  if (phone !== undefined) req.staff.phone = phone;
  await req.staff.save();
  await audit(req, "Cập nhật hồ sơ", "Tài khoản", req.staff.email);
  ok(res, withPages(req.staff));
}

export async function changePassword(req, res) {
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

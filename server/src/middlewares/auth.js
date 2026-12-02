import jwt from "jsonwebtoken";
import { ApiError } from "../utils/ApiError.js";
import { verifyAccessToken } from "../utils/tokens.js";
import { canAccess } from "../constants/roles.js";
import { Customer } from "../modules/customers/customer.model.js";
import { Staff } from "../modules/staff/staff.model.js";

function bearer(req) {
  const h = req.get("authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : null;
}

function decode(realm, token) {
  try {
    return verifyAccessToken(realm, token);
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) throw new ApiError("TOKEN_EXPIRED");
    throw new ApiError("UNAUTHENTICATED");
  }
}

/* ───── Customer realm (/me/*) ───── */

/** Bắt buộc đăng nhập khách hàng → req.customer */
export async function requireCustomer(req, _res, next) {
  const token = bearer(req);
  if (!token) throw new ApiError("UNAUTHENTICATED");
  const payload = decode("customer", token);
  const customer = await Customer.findById(payload.sub);
  if (!customer) throw new ApiError("UNAUTHENTICATED");
  req.customer = customer;
  next();
}

/** "Auth: optional": có token hợp lệ thì gắn req.customer, không có thì bỏ qua. */
export async function optionalCustomer(req, _res, next) {
  const token = bearer(req);
  if (token) {
    try {
      const payload = verifyAccessToken("customer", token);
      req.customer = await Customer.findById(payload.sub);
    } catch {
      /* token sai/hết hạn → coi như khách vãng lai */
    }
  }
  next();
}

/* ───── Staff realm (/admin/*), API.md §4 ───── */

/** Bắt buộc token nhân viên → req.staff */
export async function requireStaff(req, _res, next) {
  const token = bearer(req);
  if (!token) throw new ApiError("UNAUTHENTICATED");
  const payload = decode("staff", token);
  const staff = await Staff.findById(payload.sub);
  if (!staff) throw new ApiError("UNAUTHENTICATED");
  if (!staff.active) throw new ApiError("ACCOUNT_DISABLED");
  // Đang "đăng nhập thay" (API.md §7.1): owner gốc phải vẫn là owner đang hoạt động
  if (payload.imp) {
    const imp = await Staff.findById(payload.imp);
    if (!imp || !imp.active || imp.role !== "owner") throw new ApiError("UNAUTHENTICATED");
    req.impersonator = imp;
  }
  req.staff = staff;
  next();
}

/** Quyền theo trang admin (ma trận ROLES). Dùng sau requireStaff. */
export const requirePage = (...pages) => (req, _res, next) => {
  if (!pages.some((p) => canAccess(req.staff.role, p))) throw new ApiError("FORBIDDEN");
  next();
};

/** Quyền theo hành động, vd. chỉ owner/manager được tạo khuyến mãi. */
export const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.staff.role)) throw new ApiError("FORBIDDEN");
  next();
};

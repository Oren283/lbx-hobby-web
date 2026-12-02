import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

// API.md §3: hai realm tách biệt (secret + audience + cookie riêng).
export const REALMS = {
  customer: {
    aud: "customer",
    secret: () => env.JWT_CUSTOMER_SECRET,
    cookie: "lbx_rt",
    cookiePath: "/api/v1/auth",
    refreshMs: () => env.CUSTOMER_REFRESH_DAYS * 24 * 3600 * 1000,
  },
  staff: {
    aud: "staff",
    secret: () => env.JWT_STAFF_SECRET,
    cookie: "lbx_adm_rt",
    cookiePath: "/api/v1/admin/auth",
    refreshMs: () => env.STAFF_REFRESH_HOURS * 3600 * 1000,
  },
};

export function signAccessToken(realm, payload) {
  const r = REALMS[realm];
  return jwt.sign(payload, r.secret(), { audience: r.aud, expiresIn: env.ACCESS_TOKEN_TTL });
}

export function verifyAccessToken(realm, token) {
  const r = REALMS[realm];
  return jwt.verify(token, r.secret(), { audience: r.aud });
}

/** Refresh token: chuỗi ngẫu nhiên gửi cho client, DB chỉ lưu sha256. */
export const randomToken = () => crypto.randomBytes(48).toString("base64url");
export const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

export function setRefreshCookie(res, realm, token) {
  const r = REALMS[realm];
  res.cookie(r.cookie, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: "lax",
    path: r.cookiePath,
    maxAge: r.refreshMs(),
  });
}

export function clearRefreshCookie(res, realm) {
  const r = REALMS[realm];
  res.clearCookie(r.cookie, { httpOnly: true, secure: env.isProd, sameSite: "lax", path: r.cookiePath });
}

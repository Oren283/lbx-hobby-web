// Quản lý phiên đăng nhập dùng chung cho 2 realm "customer" và "staff" (API.md §3).
import { RefreshToken } from "./refreshToken.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { REALMS, randomToken, sha256, signAccessToken, setRefreshCookie, clearRefreshCookie } from "../../utils/tokens.js";

/**
 * Tạo access token + refresh token mới, gắn refresh vào cookie. Trả về accessToken.
 * `impersonatorId`: owner đang "đăng nhập thay" (API.md §7.1). Lưu cả vào refresh token để
 * tải lại trang vẫn giữ phiên đăng nhập thay, và vào claim `imp` của access token.
 */
export async function startSession(req, res, realm, user, { impersonatorId } = {}) {
  const refresh = randomToken();
  await RefreshToken.create({
    realm,
    userId: user._id,
    impersonatorId,
    tokenHash: sha256(refresh),
    expiresAt: new Date(Date.now() + REALMS[realm].refreshMs()),
    userAgent: req.get("user-agent"),
    ip: req.ip,
  });
  setRefreshCookie(res, realm, refresh);
  return signAccessToken(realm, {
    sub: String(user._id),
    ...(realm === "staff" ? { role: user.role } : {}),
    ...(impersonatorId ? { imp: String(impersonatorId) } : {}),
  });
}

/**
 * Xoay vòng refresh token: thu hồi token cũ, cấp token mới.
 * @returns {Promise<{ userId: string, impersonatorId?: string }>}
 */
export async function rotateSession(req, realm) {
  const raw = req.cookies?.[REALMS[realm].cookie];
  if (!raw) throw new ApiError("UNAUTHENTICATED");

  const now = new Date();
  // Đánh dấu thu hồi nguyên tử → một token chỉ dùng được đúng 1 lần
  const doc = await RefreshToken.findOneAndUpdate(
    { realm, tokenHash: sha256(raw), revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now } },
  );
  if (!doc) throw new ApiError("UNAUTHENTICATED");
  return { userId: String(doc.userId), ...(doc.impersonatorId ? { impersonatorId: String(doc.impersonatorId) } : {}) };
}

/** Thu hồi refresh token đang dùng nhưng KHÔNG xóa cookie (khi sắp đặt cookie mới ngay sau đó). */
export async function revokeCurrent(req, realm) {
  const raw = req.cookies?.[REALMS[realm].cookie];
  if (raw) await RefreshToken.updateOne({ realm, tokenHash: sha256(raw) }, { $set: { revokedAt: new Date() } });
}

/** Đăng xuất: thu hồi token trong cookie (nếu có) và xóa cookie. */
export async function endSession(req, res, realm) {
  const raw = req.cookies?.[REALMS[realm].cookie];
  if (raw) await RefreshToken.updateOne({ realm, tokenHash: sha256(raw) }, { $set: { revokedAt: new Date() } });
  clearRefreshCookie(res, realm);
}

/** Thu hồi mọi phiên của một tài khoản (đổi mật khẩu, khóa nhân viên). Giữ lại phiên hiện tại nếu truyền exceptRaw. */
export async function revokeAll(realm, userId, exceptRaw) {
  const filter = { realm, userId, revokedAt: null };
  if (exceptRaw) filter.tokenHash = { $ne: sha256(exceptRaw) };
  await RefreshToken.updateMany(filter, { $set: { revokedAt: new Date() } });
}

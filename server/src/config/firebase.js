// Xác minh Firebase ID token (đăng nhập Google qua Firebase Auth ở storefront), API.md §6.1.
// Không cần service account: token là JWT RS256 ký bằng khóa công khai của Google (securetoken).
// https://firebase.google.com/docs/auth/admin/verify-id-tokens#verify_id_tokens_using_a_third-party_jwt_library
import { createRemoteJWKSet, jwtVerify } from "jose";
import { env } from "./env.js";
import { ApiError } from "../utils/ApiError.js";

const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let keys = createRemoteJWKSet(new URL(JWKS_URL));

/** Chỉ dùng trong test: thay bộ khóa của Google bằng khóa tự sinh. */
export function setFirebaseKeysForTest(keySet) {
  keys = keySet;
}

export const firebaseEnabled = () => Boolean(env.FIREBASE_PROJECT_ID);

/**
 * → { uid, email, name, picture } của tài khoản Google đã xác minh email.
 * Token sai / hết hạn / khác project / không phải Google → 401 INVALID_CREDENTIALS.
 */
export async function verifyGoogleIdToken(idToken) {
  if (!firebaseEnabled()) throw new ApiError("BAD_REQUEST", "Đăng nhập Google chưa được bật trên máy chủ (FIREBASE_PROJECT_ID).");
  const project = env.FIREBASE_PROJECT_ID;
  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, keys, {
      issuer: `https://securetoken.google.com/${project}`,
      audience: project,
      algorithms: ["RS256"],
    }));
  } catch {
    throw new ApiError("INVALID_CREDENTIALS", "Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn, vui lòng thử lại.");
  }
  if (!payload.sub || payload.firebase?.sign_in_provider !== "google.com") {
    throw new ApiError("INVALID_CREDENTIALS", "Chỉ hỗ trợ đăng nhập bằng tài khoản Google.");
  }
  // Liên kết theo email nên email phải được Google xác minh
  if (!payload.email || payload.email_verified !== true) {
    throw new ApiError("INVALID_CREDENTIALS", "Email Google chưa được xác minh.");
  }
  return { uid: payload.sub, email: String(payload.email).toLowerCase(), name: typeof payload.name === "string" ? payload.name : "" };
}

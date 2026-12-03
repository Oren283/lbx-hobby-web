/**
 * Đăng nhập Google qua Firebase Auth (chỉ chạy ở trình duyệt).
 * Firebase chỉ dùng để lấy ID token của Google; phiên đăng nhập của shop vẫn do backend cấp (POST /auth/google, API.md §6.1),
 * nên đăng xuất khỏi Firebase ngay sau khi lấy token. SDK được import động để không làm nặng các trang khác.
 */

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

/** Có cấu hình Firebase thì mới hiện nút "Đăng nhập với Google". */
export const googleEnabled = Boolean(config.apiKey && config.authDomain && config.projectId);

/** Lỗi của Firebase → câu tiếng Việt. null = người dùng tự đóng cửa sổ (không báo lỗi). */
function message(code: string): string | null {
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
    case "auth/user-cancelled":
      return null;
    case "auth/popup-blocked":
      return "Trình duyệt đã chặn cửa sổ đăng nhập Google. Hãy cho phép cửa sổ bật lên rồi thử lại.";
    case "auth/unauthorized-domain":
      return "Tên miền này chưa được cho phép đăng nhập Google (Firebase → Authentication → Settings → Authorized domains).";
    case "auth/operation-not-allowed":
      return "Đăng nhập Google chưa được bật trong Firebase (Authentication → Sign-in method → Google).";
    case "auth/network-request-failed":
      return "Không kết nối được tới Google, vui lòng kiểm tra mạng.";
    default:
      return "Không đăng nhập được bằng Google, vui lòng thử lại.";
  }
}

/** Mở cửa sổ Google → { idToken } hoặc { error } (error null = người dùng đã hủy). */
export async function googleIdToken(): Promise<{ idToken: string } | { error: string | null }> {
  if (!googleEnabled) return { error: "Đăng nhập Google chưa được cấu hình." };
  try {
    const [{ initializeApp, getApps }, { getAuth, GoogleAuthProvider, signInWithPopup, signOut }] = await Promise.all([
      import("firebase/app"),
      import("firebase/auth"),
    ]);
    const app = getApps()[0] ?? initializeApp(config);
    const auth = getAuth(app);
    auth.languageCode = "vi";
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" }); // luôn cho chọn tài khoản Google
    const cred = await signInWithPopup(auth, provider);
    const idToken = await cred.user.getIdToken();
    await signOut(auth).catch(() => {});
    return { idToken };
  } catch (e) {
    return { error: message((e as { code?: string }).code ?? "") };
  }
}

/**
 * HTTP client của admin → backend Node.js + MongoDB (đặc tả: ../../API.md, phần /admin/*).
 *
 * CHƯA được dùng: lib/store.tsx vẫn chạy bằng dữ liệu mẫu + localStorage.
 * Khi nối backend, thay từng setter/action trong store bằng các hàm ở đây, GIỮ NGUYÊN interface `Admin`.
 *
 * - Base URL: NEXT_PUBLIC_API_URL (mặc định http://localhost:4000/api/v1) — cùng backend với storefront.
 * - Xác thực nhân viên: access token (Bearer) giữ trong bộ nhớ; refresh token trong cookie httpOnly
 *   `lbx_adm_rt` → mọi request gửi `credentials: "include"`.
 * - Quyền được kiểm tra Ở SERVER theo ROLES; 403 FORBIDDEN nghĩa là vai trò không có quyền trang đó.
 * - Lỗi luôn có dạng `{ error: { code, message, details? } }` → ném `ApiError`.
 * - Server dùng mã enum tiếng Anh; UI dùng nhãn tiếng Việt. Đổi qua lại bằng các bảng bên dưới.
 */
import type { PayStatus, ProductStatus, ShipStatus } from "./data";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export type Paged<T> = { data: T[]; meta: { page: number; limit: number; total: number; totalPages: number } };

let accessToken: string | null = null;
export const setAccessToken = (t: string | null) => { accessToken = t; };

type Opts = { method?: string; body?: unknown; query?: Record<string, string | number | boolean | string[] | undefined>; auth?: boolean; retry?: boolean };

function buildUrl(path: string, query?: Opts["query"]) {
  const url = new URL(API_URL + path);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === "") continue;
    url.searchParams.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  return url.toString();
}

/** Gọi API, trả về phần `data` (hoặc cả `{data, meta}` khi `raw: true`). */
export async function request<T>(path: string, opts: Opts & { raw?: boolean } = {}): Promise<T> {
  const res = await fetch(buildUrl(path, opts.query), {
    method: opts.method ?? "GET",
    credentials: "include",
    headers: {
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(opts.auth !== false && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  if (res.status === 401 && opts.retry !== false && !path.startsWith("/admin/auth/")) {
    if (await refresh()) return request<T>(path, { ...opts, retry: false });
  }
  if (res.status === 204) return undefined as T;

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = json?.error;
    throw new ApiError(res.status, e?.code ?? "UNKNOWN", e?.message ?? "Có lỗi xảy ra, vui lòng thử lại.", e?.details);
  }
  return (opts.raw ? json : json?.data) as T;
}

export async function refresh(): Promise<boolean> {
  try {
    const r = await request<{ accessToken: string }>("/admin/auth/refresh", { method: "POST", auth: false, retry: false });
    setAccessToken(r.accessToken);
    return true;
  } catch {
    setAccessToken(null);
    return false;
  }
}

/** Tải file (CSV xuất Excel, hóa đơn…) có kèm token. */
export async function download(path: string, filename: string, query?: Opts["query"]) {
  const res = await fetch(buildUrl(path, query), { credentials: "include", headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} });
  if (!res.ok) throw new ApiError(res.status, "DOWNLOAD_FAILED", "Không tải được file.");
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(await res.blob()), download: filename });
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ───────────── Ánh xạ enum server ↔ nhãn UI (xem API.md §2.6) ───────────── */
export const SHIP_FROM_API: Record<string, ShipStatus> = {
  PENDING: "Chờ xác nhận", PROCESSING: "Đang xử lý", SHIPPING: "Đang giao", DELIVERED: "Đã giao hàng", CANCELLED: "Đã hủy",
};
export const PAY_FROM_API: Record<string, PayStatus> = { UNPAID: "Chờ thanh toán", PAID: "Đã thanh toán", REFUNDED: "Hoàn tiền" };
export const PRODUCT_STATUS_FROM_API: Record<string, ProductStatus> = { ACTIVE: "Đang bán", HIDDEN: "Ẩn", DISCONTINUED: "Ngừng bán" };
export const REVIEW_FROM_API = { PENDING: "Chờ duyệt", APPROVED: "Đã duyệt", HIDDEN: "Ẩn" } as const;
export const POST_FROM_API = { PUBLISHED: "Đã đăng", DRAFT: "Nháp", SCHEDULED: "Lên lịch" } as const;
export const PROMO_FROM_API = { ACTIVE: "Hoạt động", PAUSED: "Tạm dừng", EXPIRED: "Hết hạn" } as const;
export const STORE_FROM_API = { OPEN: "Mở cửa", CLOSED: "Đóng cửa" } as const;
export const SUPPLIER_FROM_API = { ACTIVE: "Đang hợp tác", INACTIVE: "Ngừng hợp tác" } as const;
export const invert = <K extends string, V extends string>(m: Record<K, V>) =>
  Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k])) as Record<V, K>;

/** ISO 8601 → "dd/mm/yyyy hh:mm" (định dạng UI hiện tại, giờ Việt Nam). */
export const fromIso = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).replace(",", "");

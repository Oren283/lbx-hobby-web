/**
 * HTTP client của storefront → backend Node.js + MongoDB (đặc tả: ../../API.md).
 *
 * Dùng ở trình duyệt (lib/remote.ts → lib/store.tsx). Server Components đọc catalog qua lib/catalog.ts.
 *
 * - Base URL: NEXT_PUBLIC_API_URL (mặc định http://localhost:4000/api/v1).
 * - Xác thực khách: access token (Bearer) giữ trong bộ nhớ; refresh token nằm trong cookie httpOnly
 *   `lbx_rt` do backend đặt → mọi request gửi `credentials: "include"`.
 * - Lỗi luôn có dạng `{ error: { code, message, details? } }` → ném `ApiError`.
 * - Server dùng mã enum tiếng Anh (PENDING, PAID…); UI dùng nhãn tiếng Việt. Đổi qua lại bằng các bảng bên dưới.
 */
import type { PayStatus, ShipStatus } from "./data";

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

/** Gọi API, trả về phần `data` (hoặc cả `{data, meta}` với `request<Paged<T>>(..., { raw: true })`). */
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

  // Access token hết hạn → refresh một lần rồi thử lại.
  if (res.status === 401 && opts.retry !== false && !path.startsWith("/auth/")) {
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

/**
 * Làm mới phiên bằng cookie lbx_rt. Trả về `{ accessToken, user }` hoặc null.
 * Server xoay vòng refresh token (mỗi token dùng 1 lần) nên các lời gọi đồng thời dùng chung MỘT request.
 */
let refreshing: Promise<{ accessToken: string; user: unknown } | null> | null = null;
export function refreshSession<U = unknown>(): Promise<{ accessToken: string; user: U } | null> {
  refreshing ??= request<{ accessToken: string; user: unknown }>("/auth/refresh", { method: "POST", auth: false, retry: false })
    .then((r) => {
      setAccessToken(r.accessToken);
      return r;
    })
    .catch(() => {
      setAccessToken(null);
      return null;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing as Promise<{ accessToken: string; user: U } | null>;
}

export async function refresh(): Promise<boolean> {
  return (await refreshSession()) !== null;
}

/* ───────────── Ánh xạ enum server ↔ nhãn UI (xem API.md §2.6) ───────────── */
export const SHIP_FROM_API: Record<string, ShipStatus> = {
  PENDING: "Chờ xác nhận", PROCESSING: "Đang xử lý", SHIPPING: "Đang giao", DELIVERED: "Đã giao hàng", CANCELLED: "Đã hủy",
};
export const PAY_FROM_API: Record<string, PayStatus> = { UNPAID: "Chờ thanh toán", DEPOSITED: "Đã đặt cọc", PAID: "Đã thanh toán", REFUNDED: "Hoàn tiền" };
export const REVIEW_FROM_API = { APPROVED: "Đang hiện", HIDDEN: "Ẩn" } as const;
export const PRODUCT_STATUS_FROM_API = { ACTIVE: "Đang bán", HIDDEN: "Ẩn", DISCONTINUED: "Ngừng bán" } as const;
export const STORE_FROM_API = { OPEN: "Mở cửa", CLOSED: "Đóng cửa" } as const;
export const invert = <K extends string, V extends string>(m: Record<K, V>) =>
  Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k])) as Record<V, K>;

/** ISO 8601 → "dd/mm/yyyy hh:mm" (định dạng UI hiện tại, giờ Việt Nam). */
export const fromIso = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).replace(",", "");

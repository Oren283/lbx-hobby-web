/**
 * HTTP client của admin → backend Node.js + MongoDB (đặc tả: ../../API.md, phần /admin/*).
 *
 * Chỉ lib/store.tsx và lib/remote.ts gọi các hàm ở đây; trang KHÔNG gọi fetch trực tiếp.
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

/**
 * Làm mới phiên bằng cookie lbx_adm_rt. Trả về `{ accessToken, user }` hoặc null.
 * Server xoay vòng refresh token (mỗi token dùng 1 lần), nên các lời gọi đồng thời
 * phải dùng chung MỘT request; nếu không, request thứ hai sẽ thất bại và đăng xuất người dùng.
 */
let refreshing: Promise<{ accessToken: string; user: unknown } | null> | null = null;
export function refreshSession<U = unknown>(): Promise<{ accessToken: string; user: U } | null> {
  refreshing ??= request<{ accessToken: string; user: unknown }>("/admin/auth/refresh", { method: "POST", auth: false, retry: false })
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

/** Tải file (CSV xuất Excel, hóa đơn…) có kèm token. */
/** GET có token, trả Response thô (CSV, HTML…). Token hết hạn → refresh một lần rồi thử lại, giống request(). */
async function fetchAuthed(path: string, query?: Opts["query"]): Promise<Response> {
  const go = () => fetch(buildUrl(path, query), { credentials: "include", headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} });
  let res = await go();
  if (res.status === 401 && (await refresh())) res = await go();
  if (!res.ok) {
    const e = (await res.json().catch(() => null))?.error;
    throw new ApiError(res.status, e?.code ?? "DOWNLOAD_FAILED", e?.message ?? "Không tải được file.");
  }
  return res;
}

/** Gửi 1 file (multipart/form-data, trường "file"). Token hết hạn → refresh một lần rồi thử lại. */
export async function upload<T>(path: string, file: File): Promise<T> {
  const go = () => {
    const body = new FormData();
    body.append("file", file);
    // KHÔNG tự đặt Content-Type: trình duyệt tự thêm boundary của multipart
    return fetch(API_URL + path, { method: "POST", credentials: "include", headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {}, body });
  };
  let res = await go();
  if (res.status === 401 && (await refresh())) res = await go();
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = json?.error;
    throw new ApiError(res.status, e?.code ?? "UNKNOWN", e?.message ?? "Không tải được ảnh lên.", e?.details);
  }
  return json.data as T;
}

/** Nội dung dạng chữ (vd. hóa đơn HTML). */
export const requestText = async (path: string, query?: Opts["query"]) => (await fetchAuthed(path, query)).text();

export async function download(path: string, filename: string, query?: Opts["query"]) {
  const res = await fetchAuthed(path, query);
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(await res.blob()), download: filename });
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ───────────── Ánh xạ enum server ↔ nhãn UI (xem API.md §2.6) ───────────── */
export const SHIP_FROM_API: Record<string, ShipStatus> = {
  PENDING: "Chờ xác nhận", PROCESSING: "Đang xử lý", SHIPPING: "Đang giao", DELIVERED: "Đã giao hàng", CANCELLED: "Đã hủy",
};
export const PAY_FROM_API: Record<string, PayStatus> = { UNPAID: "Chờ thanh toán", DEPOSITED: "Đã đặt cọc", PAID: "Đã thanh toán", REFUNDED: "Hoàn tiền" };
export const PRODUCT_STATUS_FROM_API: Record<string, ProductStatus> = { ACTIVE: "Đang bán", HIDDEN: "Ẩn", DISCONTINUED: "Ngừng bán" };
export const REVIEW_FROM_API = { APPROVED: "Đang hiện", HIDDEN: "Ẩn" } as const;
export const POST_FROM_API = { PUBLISHED: "Đã đăng", DRAFT: "Nháp", SCHEDULED: "Lên lịch" } as const;
export const PROMO_FROM_API = { ACTIVE: "Hoạt động", PAUSED: "Tạm dừng", EXPIRED: "Hết hạn" } as const;
export const STORE_FROM_API = { OPEN: "Mở cửa", CLOSED: "Đóng cửa" } as const;
export const SUPPLIER_FROM_API = { ACTIVE: "Đang hợp tác", INACTIVE: "Ngừng hợp tác" } as const;
export const MOVE_TYPE_FROM_API = { PURCHASE: "Nhập mua", SALE: "Xuất bán", RETURN: "Khách trả hàng", STOCKTAKE: "Kiểm kho", TRANSFER: "Chuyển kho", ISSUE: "Xuất khác" } as const;
export const PAY_TX_STATUS_FROM_API = { PENDING: "Đang chờ", SUCCESS: "Thành công", FAILED: "Thất bại", EXPIRED: "Hết hạn" } as const;
export const WEBHOOK_RESULT_FROM_API = {
  PAID: "Đã ghi nhận", IGNORED: "Bỏ qua", DUPLICATE: "Trùng lặp", INVALID: "Sai chữ ký", FAILED: "Thất bại", NOT_FOUND: "Không thấy đơn", MISMATCH: "Lệch số tiền", ERROR: "Lỗi",
} as const;
export const PREORDER_FROM_API = { OPEN: "Đang nhận cọc", CLOSED: "Chờ phát hành", RELEASED: "Đã phát hành", ARRIVED: "Hàng đã về", COMPLETED: "Hoàn tất", CANCELLED: "Đã hủy" } as const;
export const invert = <K extends string, V extends string>(m: Record<K, V>) =>
  Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k])) as Record<V, K>;

/** ISO 8601 → "dd/mm/yyyy hh:mm" (định dạng UI hiện tại, giờ Việt Nam). */
export const fromIso = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).replace(",", "");

/**
 * Lời gọi backend từ trình duyệt (API.md §6). Chỉ lib/store.tsx và vài client island (ChatBot, checkout) dùng file này.
 * Trả về kiểu UI (lib/data.ts) nhờ lib/mappers.ts.
 */
import { request, type Paged } from "./api";
import type { Order, Product, ReturnInfo, ReturnReason, ReturnResolution, Review, Store, VietQR } from "./data";
import {
  toOrder, toProduct, toReturn, toReturnInfo, toReview, toStore,
  type ApiOrder, type ApiProduct, type ApiReturn, type ApiReturnInfo, type ApiReview, type ApiStore, type ApiUser, type ReviewSummary,
} from "./mappers";

/* ───────────── Tài khoản (§6.1) ───────────── */

type Session = { accessToken: string; user: ApiUser };
export const login = (email: string, password: string) => request<Session>("/auth/login", { method: "POST", body: { email, password }, auth: false });
export const register = (body: { name: string; email: string; phone?: string; password: string }) =>
  request<Session>("/auth/register", { method: "POST", body, auth: false });
/** Đăng nhập / đăng ký bằng Google: gửi Firebase ID token, server tạo hoặc liên kết tài khoản theo email. */
export const loginGoogle = (idToken: string) => request<Session>("/auth/google", { method: "POST", body: { idToken }, auth: false });
/** GET /me: hasPassword = false với tài khoản tạo bằng Google chưa đặt mật khẩu. */
export const me = () => request<ApiUser & { hasPassword: boolean }>("/me");
/** PATCH /me/password: currentPassword bỏ trống được khi chưa có mật khẩu. Đăng xuất các phiên khác. */
export const changePassword = (currentPassword: string, newPassword: string) =>
  request<void>("/me/password", { method: "PATCH", body: { currentPassword, newPassword } });
/** Quên mật khẩu (§6.1): gửi mã 6 số qua email. Luôn thành công như nhau dù email có tài khoản hay không. */
export const forgotPassword = (email: string) =>
  request<{ expiresInMinutes: number; resendAfterSeconds: number }>("/auth/forgot-password", { method: "POST", body: { email }, auth: false });
/** Xác thực mã trong email → phiếu đặt lại (resetToken) cho bước đặt mật khẩu mới. */
export const verifyResetCode = (email: string, code: string) =>
  request<{ resetToken: string; expiresInMinutes: number }>("/auth/verify-reset-code", { method: "POST", body: { email, code }, auth: false });
/** Đặt mật khẩu mới bằng phiếu → phiên đăng nhập mới (các phiên cũ bị đăng xuất). */
export const resetPassword = (body: { email: string; resetToken: string; newPassword: string }) =>
  request<Session>("/auth/reset-password", { method: "POST", body, auth: false });
export const logout = () => request<void>("/auth/logout", { method: "POST", auth: false });

/* ───────────── Catalog ở trình duyệt ───────────── */

/** Làm mới giá + số lượng có thể bán cho các dòng giỏ hàng (§9.1). Sku không còn bán sẽ không có trong kết quả. */
export async function productsBySku(skus: string[]): Promise<Product[]> {
  if (!skus.length) return [];
  return (await request<ApiProduct[]>("/products", { query: { skus, limit: 100 }, auth: false })).map(toProduct);
}

export const searchProducts = async (query: Record<string, string | number | boolean>) =>
  (await request<ApiProduct[]>("/products", { query, auth: false })).map(toProduct);

/** POST /chat (§6.8): LBX Bot. */
export async function chat(messages: { role: "user" | "assistant"; content: string; skus?: string[] }[], conversationId?: string, image?: { mimeType: string; data: string }, orderKeys?: { code: string; key: string }[]) {
  const r = await request<{ reply: string; products: ApiProduct[]; detail?: ApiProduct; compare?: ApiProduct[]; intent?: string; suggestions?: string[]; conversationId: string; orderKeys?: { code: string; key: string }[] }>("/chat", { method: "POST", body: { messages, conversationId, image, orderKeys } });
  // orderKeys: khóa tra cứu sau khi khách vãng lai nhập đúng mã email trong chat (§6.8)
  return { reply: r.reply, products: r.products.map(toProduct), detail: r.detail ? toProduct(r.detail) : undefined, compare: r.compare?.map(toProduct), suggestions: r.suggestions ?? [], conversationId: r.conversationId, orderKeys: r.orderKeys ?? [] };
}

export const loadStores = async (): Promise<Store[]> => (await request<ApiStore[]>("/stores", { auth: false })).map(toStore);

/* ───────────── Checkout (§6.5) ───────────── */

export type CartItem = { sku: string; qty: number };
export type Quote = {
  items: { sku: string; name: string; price: number; qty: number; available: number; lineTotal: number; deposit?: number }[];
  subtotal: number;
  promo: { code: string; type: string; discount: number; freeShip: boolean } | null;
  discount: number;
  shipFee: number;
  fee: number;
  total: number;
  /** Có hàng đặt trước: số tiền trả trước */
  depositDue?: number;
};
export const quote = (body: { items: CartItem[]; method: "SHIP" | "PICKUP"; province?: string; promoCode?: string }) =>
  request<Quote>("/checkout/quote", { method: "POST", body });

export type PublicPromo = { code: string; type: "PERCENT" | "AMOUNT" | "FREESHIP"; value: number; minOrder: number; limited: boolean; expiresAt: string };
export const promos = () => request<PublicPromo[]>("/promos");

export type OrderInput = {
  items: (CartItem & { price: number })[];
  customer: { name: string; phone: string; email: string };
  method: "SHIP" | "PICKUP";
  province?: string;
  address?: string;
  storeId?: string | null;
  payment: Order["payment"];
  promoCode?: string;
  note?: string;
};
/** vnpayUrl: trang thanh toán VNPay (đơn VNPAY), chuyển khách sang ngay sau khi đặt. */
export type PlacedOrder = { order: Order; accessKey: string; vietqr?: VietQR; vnpayUrl?: string };
export async function placeOrder(body: OrderInput): Promise<PlacedOrder> {
  const o = await request<ApiOrder>("/orders", { method: "POST", body });
  return { order: toOrder(o), accessKey: o.accessKey ?? "", vietqr: o.paymentInfo?.vietqr, vnpayUrl: o.paymentInfo?.vnpay?.payUrl };
}

/** POST /orders/:code/vnpay: URL VNPay mới để thanh toán lại đơn VNPay chưa trả. */
export const vnpayPayUrl = (code: string, key?: string) =>
  request<{ payUrl: string }>(`/orders/${encodeURIComponent(code)}/vnpay`, { method: "POST", query: { key } });

/** GET /orders/vnpay-return: gửi nguyên query vnp_* VNPay trả về để server kiểm tra chữ ký và ghi nhận. */
export const vnpayReturn = (query: Record<string, string>) =>
  request<{ code: string; paid: boolean; message: string }>("/orders/vnpay-return", { query });

/** GET /orders/:code: cần accessKey (khách vãng lai) hoặc token của chủ đơn. */
export async function viewOrder(code: string, key?: string): Promise<{ order: Order; vietqr?: VietQR }> {
  const o = await request<ApiOrder>(`/orders/${encodeURIComponent(code)}`, { query: { key } });
  return { order: toOrder(o), vietqr: o.paymentInfo?.vietqr };
}

/** POST /orders/lookup: khách vãng lai tra cứu đơn bằng mã đơn + SĐT/email → đơn + khóa tra cứu 24 giờ. */
export async function lookupOrder(code: string, contact: string): Promise<{ order: Order; key: string }> {
  const o = await request<ApiOrder>("/orders/lookup", { method: "POST", body: { code, contact }, auth: false });
  return { order: toOrder(o), key: o.accessKey ?? "" };
}

/* ───────────── Đổi trả (§6.7b) ───────────── */

export const orderReturns = async (code: string, key?: string): Promise<ReturnInfo> =>
  toReturnInfo(await request<ApiReturnInfo>(`/orders/${encodeURIComponent(code)}/returns`, { query: { key } }));
export type ReturnInput = { items: { sku: string; qty: number }[]; reason: ReturnReason; resolution: ReturnResolution; note: string };
export const requestReturn = async (code: string, body: ReturnInput, key?: string) =>
  toReturn(await request<ApiReturn>(`/orders/${encodeURIComponent(code)}/returns`, { method: "POST", body, query: { key } }));

/* ───────────── Đơn của tôi + yêu thích (§6.6) ───────────── */

export async function myOrders(): Promise<Order[]> {
  const out: Order[] = [];
  for (let page = 1; ; page++) {
    const r = await request<Paged<ApiOrder>>("/me/orders", { query: { page, limit: 100 }, raw: true });
    out.push(...r.data.map(toOrder));
    if (page >= r.meta.totalPages) return out;
  }
}
export const cancelMyOrder = async (code: string, reason: string) =>
  toOrder(await request<ApiOrder>(`/me/orders/${encodeURIComponent(code)}/cancel`, { method: "POST", body: { reason } }));

export const myWishlist = async () => (await request<ApiProduct[]>("/me/wishlist")).map(toProduct);
export const addWish = (sku: string) => request<void>(`/me/wishlist/${encodeURIComponent(sku)}`, { method: "PUT" });
export const removeWish = (sku: string) => request<void>(`/me/wishlist/${encodeURIComponent(sku)}`, { method: "DELETE" });

/* ───────────── Đánh giá (§6.3) ───────────── */

/** Đánh giá đang hiển thị và tóm tắt sao. */
export async function productReviews(slug: string): Promise<{ items: Review[]; summary: ReviewSummary }> {
  const r = await request<Paged<ApiReview> & { meta: { summary: ReviewSummary } }>(`/products/${encodeURIComponent(slug)}/reviews`, { query: { limit: 100 }, raw: true });
  return { items: r.data.map(toReview), summary: r.meta.summary };
}
/** Khách hiện tại có được viết đánh giá không (§8.25). */
export type ReviewEligibility = { canReview: boolean; reason: "LOGIN" | "NOT_PURCHASED" | "ALREADY_REVIEWED" | null };
export const reviewEligibility = (slug: string) => request<ReviewEligibility>(`/products/${encodeURIComponent(slug)}/reviews/eligibility`);
export const addReview = async (slug: string, body: { star: number; text: string }) =>
  toReview(await request<ApiReview>(`/products/${encodeURIComponent(slug)}/reviews`, { method: "POST", body }));

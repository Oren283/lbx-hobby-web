/**
 * Đổi dữ liệu backend (mã enum tiếng Anh, ngày ISO) sang kiểu UI trong lib/data.ts (nhãn tiếng Việt, "dd/mm/yyyy hh:mm").
 * Dùng chung cho Server Components (lib/catalog.ts) và trình duyệt (lib/remote.ts). Không có state, không gọi mạng.
 */
import { PAY_FROM_API, PRODUCT_STATUS_FROM_API, REVIEW_FROM_API, SHIP_FROM_API, STORE_FROM_API, fromIso } from "./api";
import type { Category, Order, Post, Product, ProductDetail, ReturnInfo, ReturnReason, ReturnRequest, ReturnResolution, Review, Store, VietQR } from "./data";

export type ApiProduct = {
  sku: string; slug: string; name: string; brand: string; category: string; price: number; oldPrice?: number | null; flash?: Product["flash"];
  status: keyof typeof PRODUCT_STATUS_FROM_API; sold: number; isNew?: boolean; featured?: boolean; isPreorder?: boolean; deposit?: number; releaseDate?: string;
  available: number; images?: string[]; ratingAvg?: number; ratingCount?: number;
  description?: string; categoryPath?: { slug: string; name: string }[];
  features?: string[]; specs?: { label: string; value: string }[];
};
export type ApiCategory = { id: string; slug: string; name: string; parent?: string; image?: string; description?: string; showInMenu: boolean; showOnHome?: boolean };
export type ApiStore = Omit<Store, "status"> & { status: keyof typeof STORE_FROM_API };
export type ApiOrder = {
  code: string; createdAt: string; customer: Order["customer"]; method: Order["method"]; address: string;
  payment: Order["payment"]; paid: string; ship: string; carrier?: string; track: string; note: string; promoCode?: string;
  items: Order["items"]; discount: number; fee: number; total: number; depositDue?: number; remaining?: number; deliveredAt?: string; log: { t: string; msg: string; by: string }[];
  cancelReason?: string; paymentInfo?: { vietqr?: VietQR; vnpay?: { payUrl: string } }; accessKey?: string;
};
export type ApiUser = { id: string; name: string; email: string; phone?: string };

export const toProduct = (p: ApiProduct): Product => ({
  sku: p.sku,
  slug: p.slug,
  name: p.name,
  brand: p.brand,
  category: p.category ?? "",
  // Trang được cache: đợt sale đã hết giờ thì hiện lại giá thường
  ...(p.flash && new Date(p.flash.endsAt) > new Date()
    ? { price: p.price, oldPrice: p.oldPrice ?? undefined, flash: p.flash }
    : { price: p.flash?.price ?? p.price, oldPrice: (p.flash ? p.flash.oldPrice : p.oldPrice) ?? undefined }),
  status: PRODUCT_STATUS_FROM_API[p.status] ?? "Đang bán",
  sold: p.sold,
  isNew: p.isNew,
  featured: p.featured,
  isPreorder: p.isPreorder,
  deposit: p.deposit,
  releaseDate: p.releaseDate,
  available: p.available,
  images: p.images ?? [],
  ratingAvg: p.ratingAvg,
  ratingCount: p.ratingCount,
  features: p.features ?? [],
  specs: p.specs ?? [],
});

export const toProductDetail = (p: ApiProduct): ProductDetail => ({
  ...toProduct(p),
  description: p.description ?? "",
  categoryPath: p.categoryPath ?? [],
});

/** Storefront chỉ nhận danh mục đang hiển thị (API.md §6.2). */
export const toCategory = (c: ApiCategory): Category => ({ id: c.id, slug: c.slug, name: c.name, parent: c.parent, image: c.image, description: c.description, visible: true, showInMenu: c.showInMenu, showOnHome: c.showOnHome ?? (!c.parent && c.showInMenu) });

export const toStore = (s: ApiStore): Store => ({ ...s, status: STORE_FROM_API[s.status] });

export const toOrder = (o: ApiOrder): Order => ({
  code: o.code,
  date: fromIso(o.createdAt),
  customer: o.customer,
  address: o.address,
  method: o.method,
  fee: o.fee,
  payment: o.payment,
  paid: PAY_FROM_API[o.paid],
  ship: SHIP_FROM_API[o.ship],
  carrier: o.carrier,
  track: o.track,
  note: o.note,
  promoCode: o.promoCode,
  discount: o.discount,
  items: o.items,
  total: o.total,
  depositDue: o.depositDue,
  remaining: o.remaining ?? 0,
  deliveredAt: o.deliveredAt,
  log: o.log.map((l) => ({ ...l, t: fromIso(l.t) })),
  cancelReason: o.cancelReason,
});

export type ApiPost = { slug: string; title: string; excerpt: string; body?: string[]; cover?: string; status: "PUBLISHED" | "DRAFT" | "SCHEDULED"; publishAt: string; author: string };
const POST_FROM_API = { PUBLISHED: "Đã đăng", DRAFT: "Nháp", SCHEDULED: "Lên lịch" } as const;
/** Danh sách tin không có body (API.md §6.4). Ngày hiển thị "dd/mm/yyyy". */
export const toPost = (p: ApiPost): Post => ({
  slug: p.slug, title: p.title, excerpt: p.excerpt, body: p.body ?? [], cover: p.cover || undefined, status: POST_FROM_API[p.status], author: p.author,
  date: fromIso(p.publishAt).slice(0, 10),
});

export type ApiReview = { id: string; sku: string; user: string; star: number; text: string; status: keyof typeof REVIEW_FROM_API; reply?: string; createdAt: string; verified?: boolean };
export type ReviewSummary = { avg: number; count: number; byStar: Record<string, number> };
export const toReview = (r: ApiReview): Review => ({
  id: r.id, sku: r.sku, user: r.user, star: r.star, text: r.text, t: fromIso(r.createdAt), status: REVIEW_FROM_API[r.status], reply: r.reply ?? "", verified: !!r.verified,
});

/* ───────────── Đổi trả (API.md §2.26, §6.7b) ───────────── */
const RETURN_FROM_API = { REQUESTED: "Chờ duyệt", APPROVED: "Đã duyệt, chờ nhận hàng", REJECTED: "Từ chối", RECEIVED: "Đã nhận hàng trả", COMPLETED: "Hoàn tất" } as const;
export type ApiReturn = {
  code: string; orderCode: string; createdAt: string; items: ReturnRequest["items"]; reason: ReturnReason; resolution: ReturnResolution;
  note: string; status: keyof typeof RETURN_FROM_API; refundAmount: number; staffNote: string;
};
export const toReturn = (r: ApiReturn): ReturnRequest => ({
  code: r.code, orderCode: r.orderCode, date: fromIso(r.createdAt), items: r.items, reason: r.reason, resolution: r.resolution,
  note: r.note, status: RETURN_FROM_API[r.status], refundAmount: r.refundAmount, staffNote: r.staffNote,
});
export type ApiReturnInfo = Omit<ReturnInfo, "items"> & { items: ApiReturn[] };
export const toReturnInfo = (i: ApiReturnInfo): ReturnInfo => ({ ...i, deadline: i.deadline ? fromIso(i.deadline) : null, items: i.items.map(toReturn) });

/**
 * Lớp nối backend cho admin: kiểu dữ liệu server (API.md §2), hàm đổi sang kiểu UI (lib/data.ts)
 * và các lời gọi /admin/*. Chỉ lib/store.tsx dùng file này.
 *
 * Quy ước: server dùng mã enum tiếng Anh + ngày ISO; UI dùng nhãn tiếng Việt + "dd/mm/yyyy hh:mm".
 * Đổi qua lại ở ĐÂY để TONE, Badge, bộ lọc trong các trang giữ nguyên.
 */
import {
  MOVE_TYPE_FROM_API, PAY_FROM_API, POST_FROM_API, PRODUCT_STATUS_FROM_API, PROMO_FROM_API, REVIEW_FROM_API, SHIP_FROM_API,
  STORE_FROM_API, SUPPLIER_FROM_API, PAY_TX_STATUS_FROM_API, PREORDER_FROM_API, WEBHOOK_RESULT_FROM_API,
  download, fromIso, invert, request, requestText, upload, type Paged,
} from "./api";
import type {
  Branch, BranchStockRow, Category, CustomerRow, Dashboard, Notice, Order, OrderPayment, PayStatus, PayTxMethod, PaymentTx, Post, Preorder, PreorderOrder, Product, ProductStatus, Promo,
  Reconciliation, ReturnRequest, Review, Role, ShipStatus, Staff, StockMove, StockTransfer, Store, Supplier, WebhookLog,
} from "./data";

/* ───────────── Kiểu dữ liệu server ───────────── */

export type ApiStaff = { id: string; name: string; email: string; phone: string; role: Role; active: boolean; pages?: string[] };
type ApiOrder = {
  code: string; createdAt: string; customer: { name: string; phone: string; email: string };
  method: "SHIP" | "PICKUP"; address: string; payment: "VIETQR" | "VNPAY" | "COD"; paid: string; ship: string;
  carrier?: string; track: string; note: string; promoCode?: string; items: Order["items"];
  discount: number; fee: number; total: number; depositDue?: number; stockOut?: boolean; log: { t: string; msg: string; by: string }[]; cancelReason?: string;
};
type ApiProduct = {
  sku: string; slug: string; name: string; brand: string; category: string; price: number; oldPrice?: number | null; flashSale?: boolean; flashPrice?: number | null; flashEndsAt?: string | null;
  cost: number; stock: number; minStock: number; status: string; sold: number; isNew?: boolean; featured?: boolean; images?: string[];
  isPreorder?: boolean; deposit?: number | null; releaseDate?: string | null; features?: string[]; specs?: { label: string; value: string }[];
};
type ApiCategory = { id: string; slug: string; name: string; parent?: string; image?: string; description?: string; visible: boolean; showInMenu: boolean; showOnHome: boolean };
type ApiSupplier = Omit<Supplier, "status"> & { status: string };
type ApiMove = Omit<StockMove, "t" | "type"> & { createdAt: string; type: keyof typeof MOVE_TYPE_FROM_API };
type ApiAudit = { id: string; t: string; by: string; action: string; target: string; detail: string };

/* ───────────── Server → UI ───────────── */

export const toStaff = (s: ApiStaff): Staff => ({
  id: s.id, name: s.name, email: s.email, phone: s.phone ?? "", role: s.role, active: s.active,
});

const toOrder = (o: ApiOrder): Order => ({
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
  stockOut: o.stockOut,
  log: o.log.map((l) => ({ ...l, t: fromIso(l.t) })),
  cancelReason: o.cancelReason,
});

const toProduct = (p: ApiProduct): Product => ({
  sku: p.sku, slug: p.slug, name: p.name, brand: p.brand, category: p.category ?? "",
  price: p.price, oldPrice: p.oldPrice ?? undefined, flashSale: p.flashSale, flashPrice: p.flashPrice ?? undefined, flashEndsAt: p.flashEndsAt ?? undefined, cost: p.cost, stock: p.stock, minStock: p.minStock,
  status: PRODUCT_STATUS_FROM_API[p.status], sold: p.sold, isNew: p.isNew, featured: p.featured, images: p.images ?? [],
  isPreorder: p.isPreorder, deposit: p.deposit ?? undefined, releaseDate: p.releaseDate ?? undefined,
  features: p.features ?? [], specs: p.specs ?? [],
});

const toCategory = (c: ApiCategory): Category => ({ id: c.id, slug: c.slug, name: c.name, parent: c.parent, image: c.image || undefined, description: c.description || undefined, visible: c.visible, showInMenu: c.showInMenu, showOnHome: c.showOnHome });

const toSupplier = (s: ApiSupplier): Supplier => ({ ...s, status: SUPPLIER_FROM_API[s.status as keyof typeof SUPPLIER_FROM_API] });

const toMove = (m: ApiMove): StockMove => ({
  id: m.id, slip: m.slip, t: fromIso(m.createdAt), dir: m.dir, type: MOVE_TYPE_FROM_API[m.type] ?? m.type,
  sku: m.sku, qty: m.qty, unitCost: m.unitCost, note: m.note, by: m.by, storeId: m.storeId,
});

export type RemoteAudit = { id: string; ts: number; t: string; by: string; action: string; target: string; detail: string };
const toAudit = (a: ApiAudit): RemoteAudit => ({ ...a, ts: Date.parse(a.t), t: fromIso(a.t) });

/* ───────────── UI → server ───────────── */

export const SHIP_TO_API = invert(SHIP_FROM_API);
export const PAY_TO_API = invert(PAY_FROM_API);
export const PRODUCT_STATUS_TO_API = invert(PRODUCT_STATUS_FROM_API);
export const SUPPLIER_TO_API = invert(SUPPLIER_FROM_API);

/* ───────────── Đọc danh sách ───────────── */

/** Tải hết các trang (limit 100/trang, §1.4). Đủ cho quy mô cửa hàng hiện tại. */
async function fetchAll<T>(path: string, query: Record<string, string | number> = {}): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; ; page++) {
    const r = await request<Paged<T>>(path, { query: { ...query, page, limit: 100 }, raw: true });
    out.push(...r.data);
    if (page >= r.meta.totalPages) return out;
  }
}

export const loadOrders = async () => (await fetchAll<ApiOrder>("/admin/orders", { sort: "-createdAt" })).map(toOrder);
export const loadProducts = async () => (await fetchAll<ApiProduct>("/admin/products", { sort: "-createdAt" })).map(toProduct);
export const loadCategories = async () => (await request<ApiCategory[]>("/admin/categories")).map(toCategory);
export const loadSuppliers = async () => (await request<ApiSupplier[]>("/admin/suppliers")).map(toSupplier);
export const loadMoves = async () => (await fetchAll<ApiMove>("/admin/stock-moves")).map(toMove);
export const loadAudit = async (pages = 5) => {
  const out: RemoteAudit[] = [];
  for (let page = 1; page <= pages; page++) {
    const r = await request<Paged<ApiAudit>>("/admin/audit-logs", { query: { page, limit: 100 }, raw: true });
    out.push(...r.data.map(toAudit));
    if (page >= r.meta.totalPages) break;
  }
  return out;
};
export const loadMyActivity = async () => (await request<ApiAudit[]>("/admin/me/activity", { query: { limit: 20 } })).map(toAudit);

/* ───────────── Phiên đăng nhập ───────────── */

export const login = (email: string, password: string) =>
  request<{ accessToken: string; user: ApiStaff }>("/admin/auth/login", { method: "POST", body: { email, password }, auth: false });
export const logout = () => request<void>("/admin/auth/logout", { method: "POST" });
export const updateMe = async (body: { name: string; phone: string }) => toStaff(await request<ApiStaff>("/admin/me", { method: "PATCH", body }));

/* ───────────── Đơn hàng (§7.4) ───────────── */

const orderPost = async (code: string, action: string, body: unknown) => toOrder(await request<ApiOrder>(`/admin/orders/${code}/${action}`, { method: "POST", body }));
export const setOrderStatus = (code: string, ship: ShipStatus, extra: { carrier?: string; track?: string }) =>
  orderPost(code, "status", { ship: SHIP_TO_API[ship], ...extra });
export const setOrderPayment = (code: string, paid: PayStatus) => orderPost(code, "payment", { paid: PAY_TO_API[paid] });
export const cancelOrder = (code: string, reason?: string) => orderPost(code, "cancel", reason ? { reason } : {});
export const addOrderNote = (code: string, note: string) => orderPost(code, "notes", { note });
export const exportOrders = (filters: { ship?: ShipStatus; paid?: PayStatus; q?: string }) =>
  download("/admin/orders/export", `don-hang-${new Date().toISOString().slice(0, 10)}.csv`, {
    ship: filters.ship ? SHIP_TO_API[filters.ship] : undefined,
    paid: filters.paid ? PAY_TO_API[filters.paid] : undefined,
    q: filters.q || undefined,
  });

/* ───────────── Sản phẩm (§7.5) ───────────── */

export type ProductInput = {
  sku?: string; name: string; brand: string; category: string; price: number; oldPrice: number | null;
  flashSale: boolean; flashPrice: number | null; flashEndsAt: string | null;
  cost: number; minStock: number; status: ProductStatus; isNew?: boolean; featured?: boolean; stock?: number; images: string[];
  isPreorder: boolean; deposit: number | null; releaseDate: string | null;
  features: string[]; specs: { label: string; value: string }[];
};
export async function saveProduct(input: ProductInput, origSku: string | null) {
  const { status, stock, sku, ...rest } = input;
  const body = { ...rest, status: PRODUCT_STATUS_TO_API[status] };
  const p = origSku
    ? await request<ApiProduct>(`/admin/products/${origSku}`, { method: "PATCH", body }) // không đổi sku / stock khi sửa
    : await request<ApiProduct>("/admin/products", { method: "POST", body: { ...body, sku, stock } });
  return toProduct(p);
}
export const setProductStatus = (skus: string[], status: ProductStatus) =>
  request<{ updated: number }>("/admin/products/bulk-status", { method: "POST", body: { skus, status: PRODUCT_STATUS_TO_API[status] } });
export const deleteProducts = (skus: string[]) =>
  request<{ deleted: string[]; discontinued: string[] }>("/admin/products/bulk-delete", { method: "POST", body: { skus } });

/* ───────────── Danh mục (§7.6) ───────────── */

export type CategoryInput = { name: string; slug?: string; parent?: string | null; image?: string; description?: string; visible: boolean; showInMenu: boolean; showOnHome: boolean };
export const createCategory = async (body: CategoryInput) => toCategory(await request<ApiCategory>("/admin/categories", { method: "POST", body }));
export const updateCategory = async (id: string, body: Partial<CategoryInput>) => toCategory(await request<ApiCategory>(`/admin/categories/${id}`, { method: "PATCH", body }));
export const deleteCategory = (id: string) => request<void>(`/admin/categories/${id}`, { method: "DELETE" });

/* ───────────── Nhà cung cấp (§7.8) ───────────── */

export type SupplierInput = Omit<Supplier, "id" | "importCount">;
export async function saveSupplier(s: SupplierInput, id: string | null) {
  const body = { ...s, code: s.code.trim() || undefined, status: SUPPLIER_TO_API[s.status] };
  return toSupplier(id ? await request<ApiSupplier>(`/admin/suppliers/${id}`, { method: "PATCH", body }) : await request<ApiSupplier>("/admin/suppliers", { method: "POST", body }));
}
export const deleteSupplier = (id: string) => request<{ result: "deleted" | "deactivated" }>(`/admin/suppliers/${id}`, { method: "DELETE" });

/* ───────────── Kho (§7.7) ───────────── */

export const importStock = (body: { supplierId: string; storeId?: string; lines: { sku: string; qty: number; unitCost: number }[]; note?: string }) =>
  request<{ slip: string }>("/admin/stock/imports", { method: "POST", body });
export const stocktake = (body: { sku: string; actual: number; note?: string; storeId?: string }) =>
  request<{ slip: string | null }>("/admin/stock/adjustments", { method: "POST", body });

/* ───────────── Đánh giá (§7.10) ───────────── */

type ApiReview = Omit<Review, "status" | "t"> & { status: keyof typeof REVIEW_FROM_API; createdAt: string };
const toReview = (r: ApiReview): Review => ({
  id: r.id, sku: r.sku, productName: r.productName, user: r.user, email: r.email ?? "", star: r.star, text: r.text,
  t: fromIso(r.createdAt), status: REVIEW_FROM_API[r.status], reply: r.reply ?? "",
});
export const REVIEW_TO_API = invert(REVIEW_FROM_API);
export const loadReviews = async () => (await fetchAll<ApiReview>("/admin/reviews")).map(toReview);
export const patchReview = async (id: string, body: { status?: Review["status"]; reply?: string }) =>
  toReview(await request<ApiReview>(`/admin/reviews/${id}`, { method: "PATCH", body: { ...body, status: body.status ? REVIEW_TO_API[body.status] : undefined } }));

/* ───────────── Tin tức (§7.11) ───────────── */

type ApiPost = Omit<Post, "status" | "date"> & { status: keyof typeof POST_FROM_API; publishAt: string };
const toPost = (p: ApiPost): Post => ({ slug: p.slug, title: p.title, excerpt: p.excerpt, body: p.body ?? [], cover: p.cover, status: POST_FROM_API[p.status], author: p.author, date: fromIso(p.publishAt) });
export const POST_TO_API = invert(POST_FROM_API);
export type PostInput = { title: string; slug?: string; excerpt: string; body: string[]; cover: string; status: Post["status"]; publishAt?: string };
export const loadPosts = async () => (await fetchAll<ApiPost>("/admin/posts")).map(toPost);
export async function savePost(input: PostInput, origSlug: string | null) {
  const body = { ...input, slug: input.slug || undefined, status: POST_TO_API[input.status] };
  return toPost(origSlug
    ? await request<ApiPost>(`/admin/posts/${origSlug}`, { method: "PATCH", body })
    : await request<ApiPost>("/admin/posts", { method: "POST", body }));
}
export const deletePost = (slug: string) => request<void>(`/admin/posts/${slug}`, { method: "DELETE" });

/* ───────────── Cửa hàng (§7.12) ───────────── */

type ApiStore = Omit<Store, "status"> & { status: keyof typeof STORE_FROM_API };
const toStore = (s: ApiStore): Store => ({ ...s, status: STORE_FROM_API[s.status] });
export const STORE_TO_API = invert(STORE_FROM_API);
export type StoreInput = Omit<Store, "id">;
export const loadStores = async () => (await request<ApiStore[]>("/admin/stores")).map(toStore);
export async function saveStore(s: StoreInput, id: string | null) {
  const body = { ...s, status: STORE_TO_API[s.status] };
  return toStore(id ? await request<ApiStore>(`/admin/stores/${id}`, { method: "PATCH", body }) : await request<ApiStore>("/admin/stores", { method: "POST", body }));
}
export const deleteStore = (id: string) => request<void>(`/admin/stores/${id}`, { method: "DELETE" });

/* ───────────── Khuyến mãi (§7.13) ───────────── */

type ApiPromo = Omit<Promo, "status" | "expires"> & { status: keyof typeof PROMO_FROM_API; effectiveStatus: keyof typeof PROMO_FROM_API; expiresAt: string };
/** Hiển thị trạng thái thực tế (ACTIVE quá hạn → "Hết hạn"). expiresAt "YYYY-MM-DD" ↔ expires "dd/mm/yyyy". */
const toPromo = (p: ApiPromo): Promo => ({
  code: p.code, type: p.type, value: p.value, minOrder: p.minOrder, used: p.used, limit: p.limit, showOnSite: p.showOnSite !== false,
  expires: p.expiresAt.split("-").reverse().join("/"), status: PROMO_FROM_API[p.effectiveStatus],
});
export const PROMO_TO_API = invert(PROMO_FROM_API);
export type PromoInput = Omit<Promo, "used">;
export const loadPromos = async () => (await request<ApiPromo[]>("/admin/promos")).map(toPromo);
export async function savePromo(p: PromoInput, isNew: boolean) {
  const [d, m, y] = p.expires.trim().split("/");
  const body = {
    type: p.type, value: p.value, minOrder: p.minOrder, limit: p.limit, status: PROMO_TO_API[p.status], showOnSite: p.showOnSite !== false,
    expiresAt: `${y}-${(m ?? "").padStart(2, "0")}-${(d ?? "").padStart(2, "0")}`,
  };
  return toPromo(isNew
    ? await request<ApiPromo>("/admin/promos", { method: "POST", body: { ...body, code: p.code } })
    : await request<ApiPromo>(`/admin/promos/${p.code}`, { method: "PATCH", body }));
}
export const deletePromo = (code: string) => request<{ result: "deleted" | "paused" }>(`/admin/promos/${code}`, { method: "DELETE" });

/* ───────────── Nhân viên (§7.14) ───────────── */

export const loadStaff = async () => (await request<ApiStaff[]>("/admin/staff")).map(toStaff);
export async function saveStaff(s: Omit<Staff, "id"> & { password?: string }, id: string | null) {
  return toStaff(id
    ? await request<ApiStaff>(`/admin/staff/${id}`, { method: "PATCH", body: { name: s.name, phone: s.phone, role: s.role, active: s.active } })
    : await request<ApiStaff>("/admin/staff", { method: "POST", body: s }));
}
export const resetStaffPassword = (id: string, password: string) => request<void>(`/admin/staff/${id}/reset-password`, { method: "POST", body: { password } });

/* ───────────── Tổng quan + thông báo (§7.2, §7.3) ───────────── */

type ApiDashboard = Omit<Dashboard, "recentOrders"> & { recentOrders: ApiOrder[] };
export const loadDashboard = async (date?: string): Promise<Dashboard> => {
  const d = await request<ApiDashboard>("/admin/dashboard", { query: { date } });
  return { ...d, recentOrders: d.recentOrders.map(toOrder) };
};
export const loadNotifications = () => request<Notice[]>("/admin/notifications");

/* ───────────── Khách hàng (§7.9) ───────────── */

type ApiCustomer = Omit<CustomerRow, "lastOrderAt" | "registeredAt"> & { lastOrderAt: string | null; registeredAt: string | null };
const toCustomer = (c: ApiCustomer): CustomerRow => ({
  ...c,
  lastOrderAt: c.lastOrderAt ? fromIso(c.lastOrderAt) : "—",
  registeredAt: c.registeredAt ? fromIso(c.registeredAt) : "—",
});
export const loadCustomers = async () => (await fetchAll<ApiCustomer>("/admin/customers", { sort: "-spent" })).map(toCustomer);
export async function loadCustomer(key: string) {
  const c = await request<ApiCustomer & { recentOrders: ApiOrder[] }>(`/admin/customers/${encodeURIComponent(key)}`);
  return { ...toCustomer(c), recentOrders: c.recentOrders.map(toOrder) };
}

/* ───────────── Hóa đơn (§7.4) ───────────── */

export const invoiceHtml = (code: string) => requestText(`/admin/orders/${encodeURIComponent(code)}/invoice`);

/* ───────────── Ảnh (§7.5) ───────────── */

/** Tải 1 ảnh lên (jpg/png/webp ≤ 5 MB) → URL tuyệt đối để lưu vào product.images. */
export const uploadImage = async (file: File) => (await upload<{ url: string }>("/admin/uploads", file)).url;

/* ───────────── Trợ lý AI (§7.16) ───────────── */

export type ChatMsg = { role: "user" | "assistant"; content: string };
/** Khối giao diện server dựng từ dữ liệu công cụ (API.md §7.16 `blocks`), đã kiểm shape phía server. */
export type BlockTone = "good" | "warn" | "bad" | "info" | "muted";
export type AssistantBlock =
  | { type: "stats"; title?: string; items: { label: string; value: string; note?: string; tone?: BlockTone }[] }
  | { type: "bars"; title?: string; unit: "vnd" | "count"; labels: string[]; series: { name: string; color: "blue" | "green" | "red" | "orange"; values: number[] }[] }
  | { type: "ranking"; title?: string; unit: string; items: { label: string; value: number; sub?: string }[] }
  | { type: "orders"; title?: string; items: { code: string; amount: number; line: string; warn?: string }[] }
  | { type: "table"; title?: string; columns: { label: string; align?: "left" | "right" }[]; rows: { v: string; tone?: BlockTone }[][]; note?: string }
  | { type: "donut"; title?: string; total: string; caption: string; center: string; centerLabel: string; segments: { label: string; value: number; display: string }[]; rows: { label: string; value: string; tone?: BlockTone }[] }
  | { type: "tasks"; title?: string; items: { icon: "clock" | "box" | "star" | "money" | "alert" | "user"; text: string; href?: string }[] }
  | { type: "steps"; title: string; items: string[] }
  | { type: "calculator"; title?: string; price: number; cost: number; discountPct: number }
  | { type: "note"; label: string; text: string };
export type AssistantReply = { reply: string; blocks: AssistantBlock[] };
export const askAssistant = async (messages: ChatMsg[]) => {
  const r = await request<AssistantReply>("/admin/assistant", { method: "POST", body: { messages } });
  return { reply: r.reply, blocks: Array.isArray(r.blocks) ? r.blocks : [] };
};

/* ───────────── Chatbot / LBX Bot (§7.17) ───────────── */

export type ChatSettings = {
  enabled: boolean; dailyPerIp: number; dailyTokens: number; minScore: number; topK: number; maxOutputTokens: number;
  adminEnabled: boolean; adminDailyPerStaff: number; adminDailyTokens: number;
  killSwitch: boolean; killSwitchBy: string; killSwitchAt: string | null; killSwitchReason: string;
};
/** Sự kiện Security Audit Log của AI (§2.23). */
export type SecurityEvent = { id: string; t: string; realm: "client" | "admin"; type: string; severity: "low" | "medium" | "high" | "critical"; actor: string; actorName?: string; role?: string; tool?: string; detail: string };
export type ChatUsage = { requests: number; tokensIn: number; tokensOut: number; flagged: number; blocked: number; failures: number };
export type ChatStats = {
  today: ChatUsage & { day: string };
  total: ChatUsage;
  days: (ChatUsage & { day: string })[];
  knowledge: { chunks: number; bySource: Record<"file" | "product" | "post" | "store" | "custom", number> };
  conversations: number;
};
export type ChatConversation = { id: string; turns: number; tokensIn: number; tokensOut: number; flagged: number; preview: string; createdAt: string; updatedAt: string };
export type ChatMessage = { role: "user" | "assistant"; content: string; at: string; skus?: string[]; tokensIn?: number; tokensOut?: number; ms?: number; flagged?: boolean };
export type KnowledgeChunk = { id: string; key: string; source: string; title: string; text: string; updatedAt: string };
export type KnowledgeDoc = { id: string; title: string; body: string; enabled: boolean; updatedAt: string; indexed?: boolean };
/** Một nhóm trong Tool Registry của LBX Bot (§6.8) + thống kê chạy. */
export type ChatTool = { tool: string; description: string; functions: { name: string; description: string; routed: boolean }[]; calls: number; errors: number; avgMs: number; router: number; model: number };
/** Một lần chạy công cụ (§2.22). */
export type ChatToolLog = { id: string; conversationId: string; intent: string; tool: string; name: string; source: "router" | "model"; args: Record<string, unknown>; ok: boolean; error?: string; ms: number; count?: number; createdAt: string };

const CB = "/admin/chatbot";
export const chatbot = {
  settings: () => request<ChatSettings>(`${CB}/settings`),
  saveSettings: (patch: Partial<Omit<ChatSettings, "killSwitch" | "killSwitchBy" | "killSwitchAt" | "killSwitchReason">>) => request<ChatSettings>(`${CB}/settings`, { method: "PUT", body: patch }),
  killSwitch: (active: boolean, reason: string) => request<ChatSettings>(`${CB}/kill-switch`, { method: "POST", body: { active, reason } }),
  securityEvents: async (query: { type?: string; realm?: string; severity?: string; page: number }) => {
    const r = await request<Paged<SecurityEvent>>(`${CB}/security-events`, { query: { ...query, limit: 20 }, raw: true });
    return { ...r, data: r.data.map((e) => ({ ...e, t: fromIso(e.t) })) };
  },
  stats: (days: number) => request<ChatStats>(`${CB}/stats`, { query: { days } }),
  conversations: async (query: { q?: string; flagged?: boolean; page: number }) => {
    const r = await request<Paged<ChatConversation>>(`${CB}/conversations`, { query: { ...query, limit: 15 }, raw: true });
    return { ...r, data: r.data.map((c) => ({ ...c, updatedAt: fromIso(c.updatedAt), createdAt: fromIso(c.createdAt) })) };
  },
  conversation: async (id: string) => {
    const c = await request<ChatConversation & { messages: ChatMessage[] }>(`${CB}/conversations/${id}`);
    return { ...c, messages: c.messages.map((m) => ({ ...m, at: fromIso(m.at) })) };
  },
  deleteConversation: (id: string) => request<void>(`${CB}/conversations/${id}`, { method: "DELETE" }),
  chunks: async (query: { source?: string; q?: string; page: number }) => {
    const r = await request<Paged<KnowledgeChunk>>(`${CB}/knowledge`, { query: { ...query, limit: 15 }, raw: true });
    return { ...r, data: r.data.map((k) => ({ ...k, updatedAt: fromIso(k.updatedAt) })) };
  },
  documents: async () => (await request<KnowledgeDoc[]>(`${CB}/documents`)).map((d) => ({ ...d, updatedAt: fromIso(d.updatedAt) })),
  createDocument: (d: { title: string; body: string; enabled: boolean }) => request<KnowledgeDoc>(`${CB}/documents`, { method: "POST", body: d }),
  updateDocument: (id: string, d: Partial<{ title: string; body: string; enabled: boolean }>) => request<KnowledgeDoc>(`${CB}/documents/${id}`, { method: "PUT", body: d }),
  deleteDocument: (id: string) => request<void>(`${CB}/documents/${id}`, { method: "DELETE" }),
  sync: () => request<{ total: number; embedded: number; removed: number }>(`${CB}/sync`, { method: "POST" }),
  /** Index lại ảnh sản phẩm cho tìm bằng ảnh (API.md §7.17, §2.25). */
  imageSync: () => request<{ products: number; images: number; embedded: number; removed: number; failed: number }>(`${CB}/image-sync`, { method: "POST" }),
  tools: (days: number) => request<ChatTool[]>(`${CB}/tools`, { query: { days } }),
  toolLogs: async (query: { tool?: string; source?: string; ok?: boolean; page: number }) => {
    const r = await request<Paged<ChatToolLog>>(`${CB}/tool-logs`, { query: { ...query, limit: 20 }, raw: true });
    return { ...r, data: r.data.map((l) => ({ ...l, createdAt: fromIso(l.createdAt) })) };
  },
};

/* ───────────── Thanh toán (§7.18) ───────────── */

type ApiPaymentTx = Omit<PaymentTx, "status" | "t"> & { status: string; effectiveStatus: keyof typeof PAY_TX_STATUS_FROM_API; createdAt: string };
type ApiOrderPayment = Omit<OrderPayment, "paid" | "ship" | "transactions"> & { paid: string; ship: string; transactions: ApiPaymentTx[] };
type ApiWebhookLog = Omit<WebhookLog, "result" | "t"> & { result: keyof typeof WEBHOOK_RESULT_FROM_API; createdAt: string };
type ApiReconciliation = Omit<Reconciliation, "issues"> & { issues: (Omit<Reconciliation["issues"][number], "t"> & { at: string })[] };

const opt = (iso?: string | null) => (iso ? fromIso(iso) : undefined);
const toTx = (t: ApiPaymentTx): PaymentTx => ({
  id: t.id, code: t.code, orderCode: t.orderCode, kind: t.kind, method: t.method, source: t.source, ref: t.ref, bankRef: t.bankRef,
  amountDue: t.amountDue, amountReceived: t.amountReceived, status: PAY_TX_STATUS_FROM_API[t.effectiveStatus], expiresAt: opt(t.expiresAt), paidAt: opt(t.paidAt),
  reason: t.reason, note: t.note ?? "", reconciled: t.reconciled, reconciledAt: opt(t.reconciledAt), reconciledBy: t.reconciledBy,
  reconcileNote: t.reconcileNote, by: t.by, t: fromIso(t.createdAt),
});
const toOrderPayment = (o: ApiOrderPayment): OrderPayment => ({ ...o, paid: PAY_FROM_API[o.paid], ship: SHIP_FROM_API[o.ship], transactions: o.transactions.map(toTx) });
export const PAY_TX_STATUS_TO_API = invert(PAY_TX_STATUS_FROM_API);
export const WEBHOOK_RESULT_TO_API = invert(WEBHOOK_RESULT_FROM_API);

export type PaymentQuery = { q?: string; status?: PaymentTx["status"]; kind?: string; method?: string; source?: string; reconciled?: boolean; from?: string; to?: string; page: number; limit?: number };
export type PaymentMeta = { page: number; limit: number; total: number; totalPages: number; counts: Record<"all" | "PENDING" | "SUCCESS" | "FAILED" | "EXPIRED", number>; sums: { received: number; refunded: number } };

const PAY = "/admin/payments";
export const payments = {
  list: async (q: PaymentQuery) => {
    const r = await request<{ data: ApiPaymentTx[]; meta: PaymentMeta }>(PAY, {
      query: { ...q, limit: q.limit ?? 20, status: q.status ? PAY_TX_STATUS_TO_API[q.status] : undefined, reconciled: q.reconciled }, raw: true,
    });
    return { data: r.data.map(toTx), meta: r.meta };
  },
  order: async (code: string) => toOrderPayment(await request<ApiOrderPayment>(`${PAY}/orders/${encodeURIComponent(code)}`)),
  collect: async (code: string, body: { method: PayTxMethod; amount: number; bankRef?: string; note?: string }) => {
    const r = await request<{ transaction: ApiPaymentTx; order: ApiOrderPayment }>(`${PAY}/orders/${encodeURIComponent(code)}/collect`, { method: "POST", body });
    return { transaction: toTx(r.transaction), order: toOrderPayment(r.order) };
  },
  refund: async (body: { orderCode: string; amount: number; method: PayTxMethod; bankRef?: string; reason: string }) => {
    const r = await request<{ transaction: ApiPaymentTx; order: ApiOrderPayment }>(`${PAY}/refunds`, { method: "POST", body });
    return { transaction: toTx(r.transaction), order: toOrderPayment(r.order) };
  },
  reconcile: async (id: string, reconciled: boolean, note?: string) => toTx(await request<ApiPaymentTx>(`${PAY}/${id}/reconcile`, { method: "POST", body: { reconciled, note } })),
  reconciliation: async (q: { from?: string; to?: string }): Promise<Reconciliation> => {
    const r = await request<ApiReconciliation>(`${PAY}/reconciliation`, { query: q });
    return { ...r, issues: r.issues.map(({ at, ...i }) => ({ ...i, t: at ? fromIso(at) : "" })) };
  },
  webhooks: async (q: { q?: string; provider?: string; result?: WebhookLog["result"]; page: number }) => {
    const r = await request<Paged<ApiWebhookLog>>(`${PAY}/webhooks`, { query: { ...q, limit: 20, result: q.result ? WEBHOOK_RESULT_TO_API[q.result] : undefined }, raw: true });
    return { ...r, data: r.data.map((l): WebhookLog => ({ ...l, result: WEBHOOK_RESULT_FROM_API[l.result], t: fromIso(l.createdAt) })) };
  },
};

/* ───────────── Đặt trước (§7.19) ───────────── */

type ApiPreorder = Omit<Preorder, "status"> & { status: keyof typeof PREORDER_FROM_API };
type ApiPreorderOrder = Omit<PreorderOrder, "date" | "paid" | "ship"> & { createdAt: string; paid: string; ship: string };
const ymdVN = (iso?: string) => (iso ? fromIso(iso) : undefined);
const toPreorder = (c: ApiPreorder): Preorder => ({
  id: c.id, code: c.code, sku: c.sku, productName: c.productName, image: c.image, price: c.price, status: PREORDER_FROM_API[c.status],
  slots: c.slots, deposit: c.deposit, expectedAt: c.expectedAt, cancelPolicy: { refundPercent: c.cancelPolicy?.refundPercent ?? 0, note: c.cancelPolicy?.note ?? "" },
  note: c.note ?? "", openedAt: ymdVN(c.openedAt), closedAt: ymdVN(c.closedAt), releasedAt: ymdVN(c.releasedAt), arrivedAt: ymdVN(c.arrivedAt),
  notifiedAt: ymdVN(c.notifiedAt), completedAt: ymdVN(c.completedAt), receiveSlip: c.receiveSlip, createdBy: c.createdBy,
  reserved: c.reserved, remainingSlots: c.remainingSlots, orderCount: c.orderCount, depositReceived: c.depositReceived, remainingDue: c.remainingDue,
});
const toPreorderOrder = (o: ApiPreorderOrder): PreorderOrder => ({ ...o, date: fromIso(o.createdAt), paid: PAY_FROM_API[o.paid], ship: SHIP_FROM_API[o.ship] });
export const PREORDER_TO_API = invert(PREORDER_FROM_API);
export type PreorderInput = { sku?: string; slots: number; deposit: number; expectedAt: string; cancelPolicy: { refundPercent: number; note: string }; note: string };

const PRE = "/admin/preorders";
const prePost = <T,>(path: string, body: unknown = {}) => request<T>(`${PRE}/${path}`, { method: "POST", body });
export const preorders = {
  list: async (q: { status?: Preorder["status"][]; q?: string } = {}) =>
    (await request<ApiPreorder[]>(PRE, { query: { q: q.q, status: q.status?.map((s) => PREORDER_TO_API[s]) } })).map(toPreorder),
  get: async (id: string) => {
    const c = await request<ApiPreorder & { orders: ApiPreorderOrder[] }>(`${PRE}/${id}`);
    return { ...toPreorder(c), orders: c.orders.map(toPreorderOrder) };
  },
  save: async (input: PreorderInput, id: string | null) => {
    const { sku, ...patch } = input;
    return toPreorder(id ? await request<ApiPreorder>(`${PRE}/${id}`, { method: "PATCH", body: patch }) : await request<ApiPreorder>(PRE, { method: "POST", body: input }));
  },
  setStatus: async (id: string, status: "Đang nhận cọc" | "Chờ phát hành" | "Đã phát hành") => toPreorder(await prePost<ApiPreorder>(`${id}/status`, { status: PREORDER_TO_API[status] })),
  receive: async (id: string, body: { supplierId: string; storeId?: string; qty: number; unitCost: number; note?: string }) => {
    const r = await prePost<{ campaign: ApiPreorder; slip: string }>(`${id}/receive`, body);
    return { campaign: toPreorder(r.campaign), slip: r.slip };
  },
  notify: async (id: string) => (await prePost<{ notified: number }>(`${id}/notify`)).notified,
  confirmDeposit: (id: string, code: string) => prePost<unknown>(`${id}/orders/${code}/confirm-deposit`),
  cancelOrder: async (id: string, code: string, reason: string) => (await prePost<{ refunded: number }>(`${id}/orders/${code}/cancel`, { reason })).refunded,
  complete: async (id: string) => toPreorder(await prePost<ApiPreorder>(`${id}/complete`)),
  cancel: async (id: string) => toPreorder(await prePost<ApiPreorder>(`${id}/cancel`)),
};

/* ───────────── Tồn kho theo chi nhánh (§7.20) ───────────── */

type ApiBranch = Omit<Branch, "status"> & { status: keyof typeof STORE_FROM_API };
type ApiTransfer = Omit<StockTransfer, "t"> & { createdAt: string };
const toBranch = (b: ApiBranch): Branch => ({ ...b, status: STORE_FROM_API[b.status] ?? "Mở cửa" });
export const loadBranches = async () => (await request<ApiBranch[]>("/admin/branches")).map(toBranch);
export type BranchMatrix = { data: BranchStockRow[]; meta: { page: number; limit: number; total: number; totalPages: number; branches: Branch[]; totals: Record<string, number> } };
type Line = { sku: string; qty: number };

export const branchStock = {
  matrix: async (q: { q?: string; page: number; limit?: number }): Promise<BranchMatrix> => {
    const r = await request<{ data: BranchStockRow[]; meta: Omit<BranchMatrix["meta"], "branches"> & { branches: ApiBranch[] } }>("/admin/stock/branches", { query: { ...q, limit: q.limit ?? 50 }, raw: true });
    return { data: r.data, meta: { ...r.meta, branches: r.meta.branches.map(toBranch) } };
  },
  transfers: async (q: { q?: string; storeId?: string; page: number }) => {
    const r = await request<Paged<ApiTransfer>>("/admin/stock/transfers", { query: { ...q, limit: 20 }, raw: true });
    return { ...r, data: r.data.map((t): StockTransfer => ({ ...t, t: fromIso(t.createdAt) })) };
  },
  transfer: async (body: { fromStoreId: string; toStoreId: string; lines: Line[]; note?: string }) => (await request<{ slip: string }>("/admin/stock/transfers", { method: "POST", body })).slip,
  export: async (body: { storeId: string; lines: Line[]; reason: string }) => (await request<{ slip: string }>("/admin/stock/exports", { method: "POST", body })).slip,
  import: async (body: { supplierId: string; storeId: string; lines: { sku: string; qty: number; unitCost: number }[]; note?: string }) => (await importStock(body)).slip,
  stocktake: async (body: { sku: string; actual: number; note?: string; storeId: string }) => (await stocktake(body)).slip,
};

/* ───────────── Đổi trả (§7.4, §8.23) ───────────── */

type ApiReturn = Omit<ReturnRequest, "date" | "log"> & { createdAt: string; log: { t: string; msg: string; by: string }[] };
const toReturn = (r: ApiReturn): ReturnRequest => ({ ...r, date: fromIso(r.createdAt), log: r.log.map((l) => ({ ...l, t: fromIso(l.t) })) });
export type ReturnStatusInput = { status: Exclude<ReturnRequest["status"], "REQUESTED">; note?: string; restock?: boolean; refundAmount?: number };
export const returns = {
  forOrder: async (orderCode: string) =>
    (await request<ApiReturn[]>("/admin/returns", { query: { orderCode, limit: 100 } })).map(toReturn),
  setStatus: async (code: string, body: ReturnStatusInput) =>
    toReturn(await request<ApiReturn>(`/admin/returns/${encodeURIComponent(code)}/status`, { method: "POST", body })),
};

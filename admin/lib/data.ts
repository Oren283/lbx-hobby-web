/**
 * Kiểu dữ liệu + hằng số của admin (không còn dữ liệu mẫu: mọi dữ liệu lấy từ backend qua lib/remote.ts).
 * - Types: khớp với model admin trong ../../API.md (đổi enum/ngày ở lib/remote.ts).
 * - ROLES phải trùng ma trận quyền phía server (server/src/constants/roles.js, API.md §4).
 * Storefront có bản riêng tại client/lib/data.ts — hai app KHÔNG import chéo nhau.
 */

/* ───────────── Types ───────────── */
export type ProductStatus = "Đang bán" | "Ẩn" | "Ngừng bán";
export type Product = {
  sku: string;
  slug: string;
  name: string;
  brand: string;
  category: string; // slug của danh mục lá
  description?: string;
  price: number;
  oldPrice?: number;
  cost: number;
  stock: number;
  minStock: number;
  status: ProductStatus;
  sold: number;
  isNew?: boolean;
  featured?: boolean;
  /** URL ảnh tuyệt đối (Cloudinary, hoặc {server}/uploads khi dev). Ảnh đầu tiên là ảnh đại diện. */
  images: string[];
};

export type Category = { id: string; slug: string; name: string; parent?: string; image?: string; visible: boolean; showInMenu: boolean };

export type ShipStatus = "Chờ xác nhận" | "Đang xử lý" | "Đang giao" | "Đã giao hàng" | "Đã hủy";
export type PayStatus = "Chờ thanh toán" | "Đã thanh toán" | "Hoàn tiền";
export type OrderItem = { sku: string; name: string; price: number; qty: number };
export type OrderLog = { t: string; msg: string; by: string };
export type Order = {
  code: string;
  date: string;
  customer: { name: string; phone: string; email: string };
  address: string;
  method: "SHIP" | "PICKUP";
  fee: number;
  payment: "VIETQR" | "COD";
  paid: PayStatus;
  ship: ShipStatus;
  carrier?: string;
  track: string;
  note: string;
  promoCode?: string;
  discount: number;
  items: OrderItem[];
  total: number;
  stockOut?: boolean;
  log: OrderLog[];
  cancelReason?: string;
  /** Giao dịch SePay khớp đơn (API.md §8.12): tiền đã về, chờ nhân viên xác nhận. */
  transfer?: { transactionId: string; amount: number; referenceCode?: string; at: string };
};

export type Promo = {
  code: string;
  type: "PERCENT" | "AMOUNT" | "FREESHIP";
  value: number;
  minOrder: number;
  used: number;
  limit: number;
  expires: string; // dd/mm/yyyy
  status: "Hoạt động" | "Tạm dừng" | "Hết hạn";
};

export type Review = {
  id: string;
  sku: string;
  productName?: string;
  user: string;
  email: string;
  star: number;
  text: string;
  t: string;
  status: "Chờ duyệt" | "Đã duyệt" | "Ẩn";
  reply: string;
};

export type Store = { id: string; name: string; province: string; address: string; phone: string; mapQuery: string; status: "Mở cửa" | "Đóng cửa" };
export type Post = { slug: string; title: string; excerpt: string; date: string; body: string[]; status: "Đã đăng" | "Nháp" | "Lên lịch"; author: string };
export type Supplier = { id: string; code: string; name: string; contact: string; phone: string; email: string; address: string; status: "Đang hợp tác" | "Ngừng hợp tác"; importCount?: number };
export type StockMove = { id: string; slip: string; t: string; dir: "IN" | "OUT" | "ADJ"; type: string; sku: string; qty: number; unitCost: number; note: string; by: string };

/** Số cấp danh mục tối đa (server kiểm tra lại, API.md §7.6). */
export const MAX_CATEGORY_DEPTH = 5;

/** Danh mục và mọi danh mục con cháu (slug). */
export function categoryTree(slug: string, cats: Category[]) {
  const c = cats.find((x) => x.slug === slug);
  if (!c) return [slug];
  const out: string[] = [];
  const walk = (id: string, slug: string, depth: number) => {
    out.push(slug);
    if (depth < MAX_CATEGORY_DEPTH) for (const k of cats) if (k.parent === id) walk(k.id, k.slug, depth + 1);
  };
  walk(c.id, c.slug, 1);
  return out;
}

/** Cây danh mục trải phẳng theo thứ tự hiển thị (cha rồi tới con), kèm cấp (0 = gốc). */
export function flattenCategories(cats: Category[]): { c: Category; depth: number }[] {
  const out: { c: Category; depth: number }[] = [];
  const ids = new Set(cats.map((c) => c.id));
  const walk = (parent: string | undefined, depth: number) => {
    if (depth >= MAX_CATEGORY_DEPTH) return;
    for (const c of cats) if ((parent ? c.parent === parent : !c.parent || !ids.has(c.parent))) {
      out.push({ c, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(undefined, 0);
  return out;
}

export const PAYMENT_LABEL = { VIETQR: "Chuyển khoản ngân hàng qua SePay (quét mã QR, tự động xác nhận)", COD: "Thanh toán khi nhận hàng (COD)" } as const;
export const METHOD_LABEL = { SHIP: "Ship tận nơi ( Toàn quốc)", PICKUP: "Nhận tại cửa hàng" } as const;

/* ───────────── Phân quyền admin ───────────── */
export type Role = "owner" | "manager" | "sales" | "warehouse" | "editor";
export type AdminPage =
  | "dashboard" | "orders" | "payments" | "products" | "categories" | "inventory" | "suppliers" | "news"
  | "customers" | "reviews" | "stores" | "promos" | "staff" | "audit" | "chatbot" | "profile";

export const ROLES: Record<Role, { label: string; pages: AdminPage[] }> = {
  owner: { label: "Chủ shop", pages: ["dashboard", "orders", "payments", "products", "categories", "inventory", "suppliers", "news", "customers", "reviews", "stores", "promos", "staff", "audit", "chatbot", "profile"] },
  manager: { label: "Quản lý", pages: ["dashboard", "orders", "payments", "products", "categories", "inventory", "suppliers", "news", "customers", "reviews", "stores", "promos", "audit", "chatbot", "profile"] },
  sales: { label: "Nhân viên bán hàng", pages: ["dashboard", "orders", "payments", "customers", "reviews", "promos", "profile"] },
  warehouse: { label: "Kho / giao hàng", pages: ["orders", "products", "categories", "inventory", "suppliers", "profile"] },
  editor: { label: "Biên tập tin tức", pages: ["news", "stores", "profile"] },
};

/** `impersonatedBy`: owner đang "đăng nhập thay" tài khoản này (API.md §7.1). */
export type Staff = { id: string; name: string; email: string; phone: string; role: Role; active: boolean; impersonatedBy?: { id: string; name: string } };

/** GET /admin/customers (API.md §7.9). lastOrderAt đã đổi sang "dd/mm/yyyy hh:mm". */
export type Tier = "VIP" | "Thân thiết" | "Mới";
export type CustomerRow = { key: string; name: string; phone: string; email: string; registered: boolean; registeredAt: string /* "dd/mm/yyyy hh:mm", "—" nếu là khách vãng lai */; orders: number; spent: number; lastOrderAt: string; tier: Tier };

/** GET /admin/dashboard (API.md §7.2). */
export type Dashboard = {
  date: string; // YYYY-MM-DD
  today: { revenue: number; orders: number };
  pending: number;
  shipping: number;
  lowStock: number;
  lowStockItems: { sku: string; name: string; stock: number; minStock: number; image?: string }[];
  revenue14d: { date: string; revenue: number; orders: number }[];
  recentOrders: Order[];
  topProducts: { sku: string; name: string; sold: number; revenue: number }[];
};

/** GET /admin/notifications (API.md §7.3). */
export type Notice = { kind: "order" | "review" | "stock" | "customer" | "payment"; key: string; msg: string; href: string };
/** Màu badge theo nhãn trạng thái (admin) */
export const TONE: Record<string, "ok" | "warn" | "bad" | "info" | "muted"> = {
  "Chờ xác nhận": "warn", "Đang xử lý": "info", "Đang giao": "info", "Đã giao hàng": "ok", "Đã hủy": "bad",
  "Chờ thanh toán": "warn", "Đã thanh toán": "ok", "Hoàn tiền": "bad",
  "Đang bán": "ok", "Sắp hết": "warn", "Hết hàng": "bad", "Ẩn": "muted", "Ngừng bán": "bad",
  "Đã đăng": "ok", "Nháp": "muted", "Lên lịch": "info",
  "Hoạt động": "ok", "Hết hạn": "muted", "Tạm dừng": "warn", "Tạm khóa": "bad",
  "Mở cửa": "ok", "Đóng cửa": "muted", "Chờ duyệt": "warn", "Đã duyệt": "ok",
  "Đang hợp tác": "ok", "Ngừng hợp tác": "muted",
};

export const SHIP_FLOW: ShipStatus[] = ["Chờ xác nhận", "Đang xử lý", "Đang giao", "Đã giao hàng", "Đã hủy"];
export const PAY_STATUS: PayStatus[] = ["Chờ thanh toán", "Đã thanh toán", "Hoàn tiền"];

export const stockLabel = (p: Pick<Product, "status" | "stock">) =>
  p.status !== "Đang bán" ? p.status : p.stock === 0 ? "Hết hàng" : p.stock <= 3 ? "Sắp hết" : "Đang bán";

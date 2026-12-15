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
  price: number;
  oldPrice?: number;
  flashSale?: boolean;
  flashPrice?: number;
  flashEndsAt?: string; // ISO
  cost: number;
  stock: number;
  minStock: number;
  status: ProductStatus;
  sold: number;
  isNew?: boolean;
  featured?: boolean;
  /** Hàng đặt trước; có deposit (< giá bán) thì bán không cần tồn kho, khách đặt cọc online (API.md §8.17) */
  isPreorder?: boolean;
  deposit?: number;
  releaseDate?: string; // "YYYY-MM"
  /** URL ảnh tuyệt đối (Cloudinary, hoặc {server}/uploads khi dev). Ảnh đầu tiên là ảnh đại diện. */
  images: string[];
  /** Khung đặc điểm trên trang sản phẩm; LBX Bot trả lời chi tiết bằng dữ liệu này (API.md §2.1) */
  features: string[];
  specs: ProductSpec[];
};

export type ProductSpec = { label: string; value: string };

/**
 * Ô "Đặc điểm" → specs. Mỗi dòng "Nhãn: giá trị"; dòng không có dấu ":" thì ghép cặp với dòng sau
 * (dán thẳng bảng đặc điểm 2 cột: "Chiều cao" / "Khoảng 180mm"). Nhãn thiếu giá trị bị bỏ.
 */
export function parseSpecs(text: string): ProductSpec[] {
  const out: ProductSpec[] = [];
  let label = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const i = line.indexOf(":");
    if (label) {
      out.push({ label, value: line });
      label = "";
    } else if (i > 0 && line.slice(i + 1).trim()) out.push({ label: line.slice(0, i).trim(), value: line.slice(i + 1).trim() });
    else label = line.replace(/:$/, "").trim();
  }
  return out;
}

export const specsText = (specs: ProductSpec[]) => specs.map((s) => `${s.label}: ${s.value}`).join("\n");

export type Category = { id: string; slug: string; name: string; parent?: string; image?: string; description?: string; visible: boolean; showInMenu: boolean; showOnHome: boolean };

export type ShipStatus = "Chờ xác nhận" | "Đang xử lý" | "Đang giao" | "Đã giao hàng" | "Đã hủy";
export type PayStatus = "Chờ thanh toán" | "Đã đặt cọc" | "Đã thanh toán" | "Hoàn tiền";
/** deposit: tiền cọc mỗi sản phẩm (hàng đặt trước, API.md §8.17) */
export type OrderItem = { sku: string; name: string; price: number; qty: number; deposit?: number };
export type OrderLog = { t: string; msg: string; by: string };
export type Order = {
  code: string;
  date: string;
  customer: { name: string; phone: string; email: string };
  address: string;
  method: "SHIP" | "PICKUP";
  fee: number;
  payment: "VIETQR" | "VNPAY" | "COD";
  paid: PayStatus;
  ship: ShipStatus;
  carrier?: string;
  track: string;
  note: string;
  promoCode?: string;
  discount: number;
  items: OrderItem[];
  total: number;
  depositDue?: number;
  stockOut?: boolean;
  log: OrderLog[];
  cancelReason?: string;
};

export type Promo = { showOnSite?: boolean;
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
  status: "Đang hiện" | "Ẩn";
  reply: string;
};

export type Store = { id: string; name: string; province: string; address: string; phone: string; mapQuery: string; status: "Mở cửa" | "Đóng cửa" };
export type Post = { slug: string; title: string; excerpt: string; date: string; body: string[]; cover?: string; status: "Đã đăng" | "Nháp" | "Lên lịch"; author: string };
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

export const PAYMENT_LABEL = { VIETQR: "Thanh toán qua Techcombank VietQR Pro", VNPAY: "Thanh toán qua VNPay", COD: "Thanh toán khi nhận hàng (COD)" } as const;
export const METHOD_LABEL = { SHIP: "Ship tận nơi ( Toàn quốc)", PICKUP: "Nhận tại cửa hàng" } as const;

/* ───────────── Phân quyền admin ───────────── */
export type Role = "owner" | "manager" | "sales" | "warehouse" | "editor";
export type AdminPage =
  | "dashboard" | "orders" | "products" | "categories" | "inventory" | "suppliers" | "news"
  | "customers" | "reviews" | "stores" | "promos" | "staff" | "audit" | "chatbot" | "profile";

export const ROLES: Record<Role, { label: string; pages: AdminPage[] }> = {
  owner: { label: "Chủ shop", pages: ["dashboard", "orders", "products", "categories", "inventory", "suppliers", "news", "customers", "reviews", "stores", "promos", "staff", "audit", "chatbot", "profile"] },
  manager: { label: "Quản lý", pages: ["dashboard", "orders", "products", "categories", "inventory", "suppliers", "news", "customers", "reviews", "stores", "promos", "staff", "audit", "chatbot", "profile"] },
  sales: { label: "Nhân viên bán hàng", pages: ["dashboard", "orders", "customers", "reviews", "promos", "profile"] },
  warehouse: { label: "Kho / giao hàng", pages: ["orders", "products", "categories", "inventory", "suppliers", "profile"] },
  editor: { label: "Biên tập tin tức", pages: ["news", "stores", "profile"] },
};

export type Staff = { id: string; name: string; email: string; phone: string; role: Role; active: boolean };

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
export type Notice = { kind: "order" | "review" | "stock" | "customer"; key: string; msg: string; href: string };
/** Màu badge theo nhãn trạng thái (admin) */
export const TONE: Record<string, "ok" | "warn" | "bad" | "info" | "muted"> = {
  "Chờ xác nhận": "warn", "Đang xử lý": "info", "Đang giao": "info", "Đã giao hàng": "ok", "Đã hủy": "bad",
  "Chờ thanh toán": "warn", "Đã đặt cọc": "info", "Đã thanh toán": "ok", "Hoàn tiền": "bad",
  "Đang bán": "ok", "Sắp hết": "warn", "Hết hàng": "bad", "Ẩn": "muted", "Ngừng bán": "bad",
  "Đã đăng": "ok", "Nháp": "muted", "Lên lịch": "info",
  "Hoạt động": "ok", "Hết hạn": "muted", "Tạm dừng": "warn", "Tạm khóa": "bad",
  "Mở cửa": "ok", "Đóng cửa": "muted", "Đang hiện": "ok",
  "Đang hợp tác": "ok", "Ngừng hợp tác": "muted",
};

export const SHIP_FLOW: ShipStatus[] = ["Chờ xác nhận", "Đang xử lý", "Đang giao", "Đã giao hàng", "Đã hủy"];
export const PAY_STATUS: PayStatus[] = ["Chờ thanh toán", "Đã đặt cọc", "Đã thanh toán", "Hoàn tiền"];

export const stockLabel = (p: Pick<Product, "status" | "stock">) =>
  p.status !== "Đang bán" ? p.status : p.stock === 0 ? "Hết hàng" : p.stock <= 3 ? "Sắp hết" : "Đang bán";

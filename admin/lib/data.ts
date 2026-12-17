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
export type StockMove = { id: string; slip: string; t: string; dir: "IN" | "OUT" | "ADJ"; type: string; sku: string; qty: number; unitCost: number; note: string; by: string; storeId?: string };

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
  | "customers" | "reviews" | "stores" | "promos" | "staff" | "audit" | "chatbot"
  | "payments" | "preorders" | "branchStock" | "profile";

export const ROLES: Record<Role, { label: string; pages: AdminPage[] }> = {
  owner: { label: "Chủ shop", pages: ["dashboard", "orders", "products", "categories", "inventory", "suppliers", "news", "customers", "reviews", "stores", "promos", "staff", "audit", "chatbot", "payments", "preorders", "branchStock", "profile"] },
  manager: { label: "Quản lý", pages: ["dashboard", "orders", "products", "categories", "inventory", "suppliers", "news", "customers", "reviews", "stores", "promos", "staff", "audit", "chatbot", "payments", "preorders", "branchStock", "profile"] },
  sales: { label: "Nhân viên bán hàng", pages: ["dashboard", "orders", "customers", "reviews", "promos", "payments", "preorders", "profile"] },
  warehouse: { label: "Kho / giao hàng", pages: ["orders", "products", "categories", "inventory", "suppliers", "preorders", "branchStock", "profile"] },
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
export type Notice = { kind: "order" | "review" | "stock" | "customer" | "security" | "return"; key: string; msg: string; href: string };

/** Yêu cầu đổi trả (API.md §2.26, §8.23). Mã enum giữ nguyên như server, nhãn ở RETURN_LABEL. */
export type ReturnStatus = "REQUESTED" | "APPROVED" | "REJECTED" | "RECEIVED" | "COMPLETED";
export type ReturnRequest = {
  code: string; orderCode: string; date: string;
  items: { sku: string; name: string; price: number; qty: number }[];
  reason: "DEFECT" | "WRONG_ITEM" | "MISSING_PARTS" | "DAMAGED_SHIPPING" | "CHANGED_MIND";
  resolution: "REFUND" | "EXCHANGE";
  note: string; status: ReturnStatus; restocked: boolean; refundAmount: number; staffNote: string;
  log: { t: string; msg: string; by: string }[];
};
export const RETURN_LABEL: Record<ReturnStatus, string> = { REQUESTED: "Chờ duyệt", APPROVED: "Đã duyệt, chờ nhận hàng", REJECTED: "Từ chối", RECEIVED: "Đã nhận hàng trả", COMPLETED: "Hoàn tất" };
export const RETURN_TONE: Record<ReturnStatus, "warn" | "info" | "bad" | "ok"> = { REQUESTED: "warn", APPROVED: "info", REJECTED: "bad", RECEIVED: "info", COMPLETED: "ok" };
export const RETURN_REASON_LABEL: Record<ReturnRequest["reason"], string> = {
  DEFECT: "Lỗi sản xuất / thiếu chi tiết khuôn", WRONG_ITEM: "Giao sai sản phẩm", MISSING_PARTS: "Thiếu phụ kiện, sách hướng dẫn",
  DAMAGED_SHIPPING: "Hư hỏng khi vận chuyển", CHANGED_MIND: "Đổi ý (còn nguyên seal)",
};
/** Màu badge theo nhãn trạng thái (admin) */
export const TONE: Record<string, "ok" | "warn" | "bad" | "info" | "muted"> = {
  "Chờ xác nhận": "warn", "Đang xử lý": "info", "Đang giao": "info", "Đã giao hàng": "ok", "Đã hủy": "bad",
  "Chờ thanh toán": "warn", "Đã đặt cọc": "info", "Đã thanh toán": "ok", "Hoàn tiền": "bad",
  "Đang bán": "ok", "Sắp hết": "warn", "Hết hàng": "bad", "Ẩn": "muted", "Ngừng bán": "bad",
  "Đã đăng": "ok", "Nháp": "muted", "Lên lịch": "info",
  "Hoạt động": "ok", "Hết hạn": "muted", "Tạm dừng": "warn", "Tạm khóa": "bad",
  "Mở cửa": "ok", "Đóng cửa": "muted", "Đang hiện": "ok",
  "Đang hợp tác": "ok", "Ngừng hợp tác": "muted",
  // Giao dịch thanh toán (§2.17) + lịch sử webhook (§2.18)
  "Đang chờ": "warn", "Thành công": "ok", "Thất bại": "bad",
  "Đã ghi nhận": "ok", "Bỏ qua": "muted", "Trùng lặp": "muted", "Sai chữ ký": "bad", "Không thấy đơn": "warn", "Lệch số tiền": "warn", "Lỗi": "bad",
  // Đợt đặt trước (§2.19)
  "Đang nhận cọc": "info", "Chờ phát hành": "warn", "Đã phát hành": "info", "Hàng đã về": "ok", "Hoàn tất": "ok",
};

export const SHIP_FLOW: ShipStatus[] = ["Chờ xác nhận", "Đang xử lý", "Đang giao", "Đã giao hàng", "Đã hủy"];
export const PAY_STATUS: PayStatus[] = ["Chờ thanh toán", "Đã đặt cọc", "Đã thanh toán", "Hoàn tiền"];

export const stockLabel = (p: Pick<Product, "status" | "stock">) =>
  p.status !== "Đang bán" ? p.status : p.stock === 0 ? "Hết hàng" : p.stock <= 3 ? "Sắp hết" : "Đang bán";

/* ───────────── Thanh toán (API.md §2.17, §2.18, §7.18) ───────────── */
export type PayTxStatus = "Đang chờ" | "Thành công" | "Thất bại" | "Hết hạn";
export type PayTxKind = "FULL" | "DEPOSIT" | "REMAINDER" | "REFUND";
export type PayTxMethod = "VIETQR" | "VNPAY" | "COD" | "CASH" | "BANK";
export type PayTxSource = "CHECKOUT" | "WEBHOOK" | "IPN" | "RETURN" | "MANUAL" | "MIGRATION";
export const PAY_TX_STATUS: PayTxStatus[] = ["Đang chờ", "Thành công", "Thất bại", "Hết hạn"];
export const TX_KIND_LABEL: Record<PayTxKind, string> = { FULL: "Thanh toán đủ", DEPOSIT: "Tiền cọc", REMAINDER: "Phần còn lại", REFUND: "Hoàn tiền" };
export const TX_METHOD_LABEL: Record<PayTxMethod, string> = { VIETQR: "VietQR", VNPAY: "VNPay", COD: "COD", CASH: "Tiền mặt", BANK: "Chuyển khoản" };
export const TX_SOURCE_LABEL: Record<PayTxSource, string> = {
  CHECKOUT: "Đặt hàng", WEBHOOK: "Webhook VietQR", IPN: "IPN VNPay", RETURN: "VNPay trả về", MANUAL: "Nhân viên", MIGRATION: "Dữ liệu cũ",
};
export type PaymentTx = {
  id: string; code: string; orderCode: string; kind: PayTxKind; method: PayTxMethod; source: PayTxSource;
  ref?: string; bankRef?: string; amountDue: number; amountReceived: number; status: PayTxStatus;
  expiresAt?: string; paidAt?: string; reason?: string; note: string;
  reconciled: boolean; reconciledAt?: string; reconciledBy?: string; reconcileNote?: string; by: string; t: string;
};
export type OrderPayment = {
  orderCode: string; payment: PayTxMethod; paid: PayStatus; ship: ShipStatus; total: number; depositDue: number | null;
  dueNow: number; received: number; refunded: number; remaining: number; transactions: PaymentTx[];
};
export type WebhookResult = "Đã ghi nhận" | "Bỏ qua" | "Trùng lặp" | "Sai chữ ký" | "Thất bại" | "Không thấy đơn" | "Lệch số tiền" | "Lỗi";
export type WebhookLog = {
  id: string; provider: "vietqr" | "vnpay"; channel: string; transactionId?: string; orderCode?: string; amount?: number;
  signatureOk: boolean; result: WebhookResult; message: string; payload: Record<string, unknown>; ip?: string; t: string;
};
export type ReconIssueType = "AMOUNT_MISMATCH" | "MONEY_NOT_APPLIED" | "UNMATCHED" | "ORDER_WITHOUT_TX" | "REFUND_DUE";
export const RECON_ISSUE_LABEL: Record<ReconIssueType, string> = {
  AMOUNT_MISMATCH: "Lệch số tiền", MONEY_NOT_APPLIED: "Tiền về chưa ghi vào đơn", UNMATCHED: "Không khớp đơn", ORDER_WITHOUT_TX: "Đơn thiếu giao dịch", REFUND_DUE: "Chờ hoàn tiền",
};
export type Reconciliation = {
  from: string; to: string;
  byMethod: { method: PayTxMethod; count: number; received: number; refunded: number; net: number }[];
  totals: { count: number; received: number; refunded: number; net: number; reconciled: number; unreconciled: number };
  issues: { type: ReconIssueType; orderCode?: string; txCode?: string; txId?: string; amount: number; message: string; t: string }[];
};

/* ───────────── Đặt trước / hàng Order (API.md §2.19, §7.19) ───────────── */
export type PreorderStatus = "Đang nhận cọc" | "Chờ phát hành" | "Đã phát hành" | "Hàng đã về" | "Hoàn tất" | "Đã hủy";
export const PREORDER_FLOW: PreorderStatus[] = ["Đang nhận cọc", "Chờ phát hành", "Đã phát hành", "Hàng đã về", "Hoàn tất"];
export type Preorder = {
  id: string; code: string; sku: string; productName: string; image?: string; price: number | null; status: PreorderStatus;
  slots: number; deposit: number; expectedAt: string /* YYYY-MM-DD */; cancelPolicy: { refundPercent: number; note: string }; note: string;
  openedAt?: string; closedAt?: string; releasedAt?: string; arrivedAt?: string; notifiedAt?: string; completedAt?: string; receiveSlip?: string;
  createdBy: string; reserved: number; remainingSlots: number | null; orderCount: number; depositReceived: number; remainingDue: number;
};
export type PreorderOrder = {
  code: string; date: string; customer: { name: string; phone: string; email: string }; qty: number; total: number; depositDue: number | null;
  received: number; remaining: number; paid: PayStatus; ship: ShipStatus; notified: boolean;
};

/* ───────────── Tồn kho theo chi nhánh (API.md §2.20, §2.21, §7.20) ───────────── */
export type Branch = { id: string; name: string; province: string; status: Store["status"]; isDefault: boolean };
export type BranchStockRow = { sku: string; name: string; image?: string; stock: number; held: number; available: number; minStock: number; byBranch: Record<string, number> };
export type StockTransfer = { id: string; slip: string; fromStoreId: string; toStoreId: string; fromName: string; toName: string; lines: { sku: string; name: string; qty: number }[]; note: string; by: string; t: string };

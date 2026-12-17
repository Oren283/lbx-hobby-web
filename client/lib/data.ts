/**
 * Kiểu dữ liệu + hằng số của storefront.
 * - Types: khớp với model public trong ../../API.md (Product public KHÔNG có cost/stock/minStock; chỉ có `available`).
 *   Dữ liệu sản phẩm, danh mục, cửa hàng, đơn hàng lấy từ backend (lib/catalog.ts phía server, lib/store.tsx phía trình duyệt).
 * - Hằng số (nhãn, luồng trạng thái): giữ lại.
 * Admin có bản riêng tại admin/lib/data.ts — hai app KHÔNG import chéo nhau.
 */

/* ───────────── Types ───────────── */
export type ProductStatus = "Đang bán" | "Ẩn" | "Ngừng bán";
export type Product = {
  sku: string;
  slug: string;
  name: string;
  brand: string;
  category: string; // slug của danh mục lá; "" = chưa có danh mục (hiện NO_CATEGORY_LABEL)
  price: number;
  oldPrice?: number;
  /** Flash sale đang chạy: price là giá sale; flash.price / flash.oldPrice là giá thường khi hết giờ. */
  flash?: { startsAt: string; endsAt: string; price: number; oldPrice?: number };
  status: ProductStatus;
  sold: number;
  isNew?: boolean;
  featured?: boolean;
  isPreorder?: boolean;
  /** Hàng đặt trước có cọc: tiền cọc mỗi sản phẩm, tháng phát hành "YYYY-MM" (API.md §8.17) */
  deposit?: number;
  releaseDate?: string;
  /** Số lượng có thể bán = tồn − đang giữ (API.md §8.3) */
  available: number;
  images: string[];
  ratingAvg?: number;
  ratingCount?: number;
  /** Khung đặc điểm do admin nhập (API.md §2.1) */
  features: string[];
  specs: { label: string; value: string }[];
};

/** GET /products/:slug trả thêm mô tả và đường dẫn danh mục. */
/** Nhãn khi sản phẩm chưa được gán danh mục (API.md §2.1 category = ""). */
export const NO_CATEGORY_LABEL = "Danh mục chưa xác định";

export type ProductDetail = Product & { description: string; categoryPath: { slug: string; name: string }[] };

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
  /** Đơn có hàng đặt trước: số tiền trả trước (cọc), phần còn lại trả khi nhận */
  depositDue?: number;
  /** Khách còn phải trả: chưa trả → cả đơn, đã cọc → phần còn lại, còn lại 0 (API.md §8.24) */
  remaining: number;
  /** Giao xong lúc (ISO), mốc tính hạn đổi trả (API.md §8.23) */
  deliveredAt?: string;
  log: OrderLog[];
  cancelReason?: string;
};

/** Yêu cầu đổi trả (API.md §2.26). */
export type ReturnStatus = "Chờ duyệt" | "Đã duyệt, chờ nhận hàng" | "Từ chối" | "Đã nhận hàng trả" | "Hoàn tất";
export type ReturnReason = "DEFECT" | "WRONG_ITEM" | "MISSING_PARTS" | "DAMAGED_SHIPPING" | "CHANGED_MIND";
export type ReturnResolution = "REFUND" | "EXCHANGE";
export type ReturnRequest = {
  code: string;
  orderCode: string;
  date: string;
  items: { sku: string; name: string; price: number; qty: number }[];
  reason: ReturnReason;
  resolution: ReturnResolution;
  note: string;
  status: ReturnStatus;
  refundAmount: number;
  staffNote: string;
};
/** GET /orders/:code/returns */
export type ReturnInfo = {
  eligible: boolean;
  reason: string | null;
  /** Hạn cuối "dd/mm/yyyy hh:mm" */
  deadline: string | null;
  returnable: { sku: string; name: string; price: number; qty: number }[];
  items: ReturnRequest[];
};
export const RETURN_REASON_LABEL: Record<ReturnReason, string> = {
  DEFECT: "Lỗi sản xuất / thiếu chi tiết khuôn",
  WRONG_ITEM: "Giao sai sản phẩm",
  MISSING_PARTS: "Thiếu phụ kiện, sách hướng dẫn",
  DAMAGED_SHIPPING: "Hộp / sản phẩm hư hỏng khi vận chuyển",
  CHANGED_MIND: "Đổi ý, sản phẩm còn nguyên seal",
};
export const RETURN_RESOLUTION_LABEL: Record<ReturnResolution, string> = { REFUND: "Hoàn tiền", EXCHANGE: "Đổi sản phẩm mới" };
/** Số ngày được đổi trả sau khi nhận hàng (khớp RETURN_WINDOW_DAYS mặc định của server). */
export const RETURN_DAYS = 30;

/** Thông tin chuyển khoản VietQR server trả kèm đơn chưa thanh toán (API.md §6.5). */
export type VietQR = { bin: string; account: string; accountName: string; amount: number; addInfo: string; qrUrl: string };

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

/** Đánh giá công khai: API không trả email người viết (API.md §6.3). */
export type Review = {
  id: string;
  sku: string;
  user: string;
  email?: string;
  star: number;
  text: string;
  t: string;
  status: "Đang hiện" | "Ẩn";
  reply: string;
  /** Người viết đã mua và nhận sản phẩm (API.md §8.25) */
  verified: boolean;
};

export type Store = { id: string; name: string; province: string; address: string; phone: string; mapQuery: string; status: "Mở cửa" | "Đóng cửa" };
export type Post = { slug: string; title: string; excerpt: string; date: string; body: string[]; cover?: string; status: "Đã đăng" | "Nháp" | "Lên lịch"; author: string };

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

/** Ô thương hiệu trang chủ (2 hàng) */
export const BRAND_TILES: [label: string, href: string][] = [
  ["TAMASHII NATIONS", "/danh-muc/metal-build"],
  ["BANDAI HOBBY", "/danh-muc/bandai-hobby"],
  ["MOSHOW TOYS", "/danh-muc/action-figures"],
  ["MOTOR NUCLEAR", "/danh-muc/tat-ca?q=MNQ"],
  ["CANGDAO", "/danh-muc/cangdao"],
  ["MODEL KITS ( Mô Hình Lắp Ráp Trung )", "/danh-muc/model-kit"],
  ["ACTION FIGURES", "/danh-muc/action-figures"],
  ["Dụng Cụ Hỗ Trợ", "/danh-muc/dung-cu"],
  ["TTCS", "/danh-muc/model-kit"],
  ["MG ( Master Grade ) Bandai", "/danh-muc/mg"],
  ["SNAA", "/danh-muc/snaa"],
  ["In Era +", "/danh-muc/in-era"],
  ["MGSD ( Master Grade SD )", "/danh-muc/mgsd"],
  ["RG ( Real Grade ) Bandai", "/danh-muc/rg"],
  ["PG ( Perfect Grade ) Bandai", "/danh-muc/pg"],
  ["HG ( High Grade ) Bandai", "/danh-muc/hg"],
];

export const PAYMENT_LABEL = { VIETQR: "Thanh toán qua Techcombank VietQR Pro", VNPAY: "Thanh toán qua VNPay (ATM, thẻ quốc tế, QR ngân hàng)", COD: "Thanh toán khi nhận hàng (COD)" } as const;
export const METHOD_LABEL = { SHIP: "Ship tận nơi ( Toàn quốc)", PICKUP: "Nhận tại cửa hàng" } as const;

/** Màu badge theo nhãn trạng thái đơn hàng */
export const TONE: Record<string, "ok" | "warn" | "bad" | "info" | "muted"> = {
  "Chờ xác nhận": "warn", "Đang xử lý": "info", "Đang giao": "info", "Đã giao hàng": "ok", "Đã hủy": "bad",
  "Chờ thanh toán": "warn", "Đã đặt cọc": "info", "Đã thanh toán": "ok", "Hoàn tiền": "bad",
  "Đang bán": "ok", "Sắp hết": "warn", "Hết hàng": "bad", "Ẩn": "muted", "Ngừng bán": "bad",
  "Đã đăng": "ok", "Nháp": "muted", "Lên lịch": "info",
  "Hoạt động": "ok", "Hết hạn": "muted", "Tạm dừng": "warn", "Tạm khóa": "bad",
  "Mở cửa": "ok", "Đóng cửa": "muted", "Đang hiện": "ok",
  "Chờ duyệt": "warn", "Đã duyệt, chờ nhận hàng": "info", "Từ chối": "bad", "Đã nhận hàng trả": "info", "Hoàn tất": "ok",
  "Đang hợp tác": "ok", "Ngừng hợp tác": "muted",
};

export const SHIP_FLOW: ShipStatus[] = ["Chờ xác nhận", "Đang xử lý", "Đang giao", "Đã giao hàng", "Đã hủy"];

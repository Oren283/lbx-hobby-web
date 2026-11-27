/**
 * Kiểu dữ liệu + hằng số + DỮ LIỆU MẪU của admin.
 * - Types: khớp với model admin trong ../../API.md.
 * - Hằng số (ROLES, TONE, SHIP_FLOW, PAY_STATUS, nhãn): giữ lại khi có backend; ROLES phải trùng ma trận quyền phía server.
 * - Dữ liệu mẫu (PRODUCTS, ORDERS, STAFF, …): chỉ dùng cho demo, bỏ dần khi thay bằng lời gọi API trong lib/api.ts.
 * Storefront có bản riêng tại client/lib/data.ts — hai app KHÔNG import chéo nhau.
 */
import { slugify } from "./format";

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
  cost: number;
  stock: number;
  minStock: number;
  status: ProductStatus;
  sold: number;
  isNew?: boolean;
  featured?: boolean;
};

export type Category = { id: string; slug: string; name: string; parent?: string; visible: boolean; showInMenu: boolean };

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
  id: number;
  sku: string;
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
export type Supplier = { id: string; code: string; name: string; contact: string; phone: string; email: string; address: string; status: "Đang hợp tác" | "Ngừng hợp tác" };
export type StockMove = { id: string; slip: string; t: string; dir: "IN" | "OUT" | "ADJ"; type: string; sku: string; qty: number; unitCost: number; note: string; by: string };

/* ───────────── Catalog ───────────── */
export const CATEGORIES: Category[] = [
  { id: "c1", slug: "bandai-hobby", name: "BANDAI HOBBY", visible: true, showInMenu: true },
  { id: "c2", slug: "hg", name: "HG ( High Grade ) Bandai", parent: "c1", visible: true, showInMenu: true },
  { id: "c3", slug: "rg", name: "RG ( Real Grade ) Bandai", parent: "c1", visible: true, showInMenu: true },
  { id: "c4", slug: "mg", name: "MG ( Master Grade ) Bandai", parent: "c1", visible: true, showInMenu: true },
  { id: "c5", slug: "pg", name: "PG ( Perfect Grade ) Bandai", parent: "c1", visible: true, showInMenu: true },
  { id: "c6", slug: "mgsd", name: "MGSD ( Master Grade SD )", parent: "c1", visible: true, showInMenu: true },
  { id: "c7", slug: "mgex", name: "MGEX ( Master Grade Extreme )", parent: "c1", visible: true, showInMenu: false },
  { id: "c8", slug: "metal-build", name: "METAL BUILD ( Mô Hình Lắp Sẵn )", visible: true, showInMenu: true },
  { id: "c9", slug: "model-kit", name: "MODEL KIT ( Mô Hình Lắp Ráp TQ )", visible: true, showInMenu: true },
  { id: "c10", slug: "snaa", name: "SNAA", parent: "c9", visible: true, showInMenu: true },
  { id: "c11", slug: "in-era", name: "In Era +", parent: "c9", visible: true, showInMenu: true },
  { id: "c12", slug: "cangdao", name: "CANGDAO", parent: "c9", visible: true, showInMenu: true },
  { id: "c13", slug: "dung-cu", name: "Dụng Cụ Hỗ Trợ", visible: true, showInMenu: true },
  { id: "c14", slug: "action-figures", name: "ACTION FIGURES", visible: true, showInMenu: true },
];

type Seed = [sku: string, name: string, brand: string, category: string, price: number, oldPrice: number, stock: number, sold: number, flags?: "featured" | "new"];
const SEED: Seed[] = [
  ["MGX0001", "[ HÀNG ORDER ] MGEX 1/100 STRIKE FREEDOM GUNDAM [TWILIGHT COATING]", "Bandai", "mgex", 24500000, 0, 0, 1, "featured"],
  ["MB0322", "[ HÀNG ORDER ] METAL BUILD Kämpfer (MS-18E) CÓ HÀNG ( 10 - 15 NGÀY )", "Bandai Spirits", "metal-build", 14355000, 16500000, 1, 2, "featured"],
  ["MB0355", "[ HÀNG ORDER ] METAL BUILD DRAGON SCALE Lancelot Albion Có Hàng ( 10 - 15 NGÀY )", "Bandai Spirits", "metal-build", 8091000, 9300000, 12, 4, "featured"],
  ["MB0341", "[ HÀNG ORDER ] METAL BUILD Gundam Dynames Saga CÓ HÀNG ( 10 - 15 NGÀY )", "Bandai Spirits", "metal-build", 8091000, 9300000, 2, 9, "featured"],
  ["MB0360", "[ HÀNG ORDER ] METAL BUILD DRAGON SCALE MARISHITEN -PURE ELEMENTS GUREN có hàng ( 10 - 15 NGÀY )", "Bandai Spirits", "metal-build", 8265000, 9500000, 5, 3, "featured"],
  ["MB0318", "[ HÀNG ORDER ] METAL BUILD Crossbone Gundam X1 Half Cloth CÓ HÀNG ( 10 - 15 NGÀY )", "Bandai Spirits", "metal-build", 9483000, 10900000, 0, 6, "featured"],
  ["IE0007", "Mô Hình Lắp Ráp Model Kit FENRIR của In Era+", "In Era+", "in-era", 2001000, 2300000, 2, 5, "new"],
  ["SN0008", "Mô hình Lắp Ráp SC008 RG/BE 1/144 Soul Spear Lamorak của SNAA", "SNAA", "snaa", 304500, 350000, 12, 11, "new"],
  ["BDI2401", "Mô Hình Lắp Ráp Gundam HG GQ 1/144 GQuuuuuuX - Endymion Unit Awakened", "Bandai", "hg", 678600, 780000, 12, 7, "new"],
  ["SN0004", "Mô Hình Lắp Ráp RG/BE 1/144 SC-004 Achilles SNAA (Tặng kèm decal)", "SNAA", "snaa", 243600, 280000, 12, 14, "new"],
  ["BDI2107", "Mô Hình Lắp Ráp Gundam MG 1/100 Rick Dias - Quattro Bajeena color của Bandai", "Bandai", "mg", 950000, 0, 0, 3],
  ["BDI2155", "Mô Hình Lắp Ráp Gundam MG 1/100 XXXG-01D Gundam Deathscythe EW của Bandai", "Bandai", "mg", 1150000, 0, 8, 5],
  ["MNQ0009", "[ HÀNG ORDER ] Mô Hình Metal Build MNQ-XH09X Guan Yu + Chi Yan Long Ju Guan Vũ", "MNQ", "metal-build", 15500000, 0, 3, 1],
  ["BDI2318", "BANDAI - MÔ HÌNH LẮP RÁP HG 1/144 GUNDAM AERIAL", "Bandai", "hg", 200000, 230000, 14, 12],
  ["PVN1968", "SNAA - MÔ HÌNH LẮP RÁP 1/144 SC-010 FURIOUS WARHAMMER GALAHAD", "SNAA", "snaa", 330000, 380000, 3, 7],
  ["BDI2190", "BANDAI - MÔ HÌNH LẮP RÁP MG 1/100 FREEDOM GUNDAM VER 2.0", "Bandai", "mg", 1150000, 0, 6, 4],
  ["BDI2214", "BANDAI - MÔ HÌNH LẮP RÁP RG 1/144 NU GUNDAM", "Bandai", "rg", 850000, 950000, 0, 9],
  ["GH0120", "Kìm cắt GodHand SPN-120", "GodHand", "dung-cu", 890000, 0, 22, 15],
];

export const PRODUCTS: Product[] = SEED.map(([sku, name, brand, category, price, oldPrice, stock, sold, flag]) => ({
  sku,
  slug: slugify(name).slice(0, 80) + "-" + sku.toLowerCase(),
  name,
  brand,
  category,
  price,
  oldPrice: oldPrice || undefined,
  cost: Math.round((price * 0.7) / 1000) * 1000,
  stock,
  minStock: 3,
  status: sku === "MGX0001" ? "Ẩn" : "Đang bán",
  sold,
  featured: flag === "featured",
  isNew: flag === "new",
}));

/** Danh mục và tất cả danh mục con */
export function categoryTree(slug: string, cats: Category[] = CATEGORIES) {
  const c = cats.find((x) => x.slug === slug);
  if (!c) return [slug];
  return [c.slug, ...cats.filter((x) => x.parent === c.id).map((x) => x.slug)];
}

/* ───────────── Cửa hàng, tin tức ───────────── */
export const STORES: Store[] = [
  { id: "s1", name: "Chi nhánh Đống Đa", province: "Hà Nội", address: "Số 1 Ngõ 81 Hoàng Cầu, Phường Đống Đa, Thành Phố Hà Nội", phone: "0326186094", mapQuery: "Số 1 Ngõ 81 Hoàng Cầu, Đống Đa, Hà Nội", status: "Mở cửa" },
  { id: "s2", name: "Chi nhánh Phú Nhuận", province: "Hồ Chí Minh", address: "Số 167 Thích Quảng Đức, Phường Đức Nhuận, Thành Phố Hồ Chí Minh", phone: "0358048604", mapQuery: "167 Thích Quảng Đức, Phú Nhuận, Hồ Chí Minh", status: "Mở cửa" },
  { id: "s3", name: "Chi nhánh Quận 7", province: "Hồ Chí Minh", address: "Số 185 Nguyễn Thị Thập, Phường Tân Mỹ, Thành Phố Hồ Chí Minh", phone: "0396595604", mapQuery: "185 Nguyễn Thị Thập, Quận 7, Hồ Chí Minh", status: "Mở cửa" },
];

const BODY = [
  "Dòng G Frame FA tiếp tục trở lại với ba mẫu mới, phát hành tháng 3 tại các cửa hàng bán lẻ và trên kênh trực tuyến của Bandai.",
  "Mỗi hộp gồm phần khung (Frame) có khớp cử động và phần giáp (Armor) gắn ngoài, cho phép phối nhiều tư thế trưng bày.",
  "LBX HOBBY nhận đặt trước tại cả ba chi nhánh và trên website. Khách đặt trước được giữ giá và nhận hàng sớm nhất khi hàng về.",
];
export const POSTS: Post[] = [
  { slug: "g-frame-fa-09", title: "\"Mobile Suit Gundam G Frame FA 09\" ra mắt vào ngày 16 tháng 3! Xuất hiện Ξ Gundam, GFreD và Zaku II", excerpt: "Dòng G Frame FA tiếp tục trở lại với ba mẫu mới, phát hành tháng 3 tại các cửa hàng...", date: "17/03/2026", body: BODY, status: "Đã đăng", author: "Ngọc Anh" },
  { slug: "metal-build-dynames-saga", title: "METAL BUILD Gundam Dynames Saga mở đặt trước, có hàng sau 10 - 15 ngày", excerpt: "Phiên bản Saga với lớp sơn mới và bộ vũ khí GN Sniper Rifle cải tiến...", date: "16/03/2026", body: BODY, status: "Đã đăng", author: "Ngọc Anh" },
  { slug: "snaa-sc-010-galahad", title: "SNAA SC-010 Furious Warhammer Galahad: mẫu kit Trung Quốc đáng chú ý tháng này", excerpt: "Tỷ lệ 1/144, khung trong suốt, tặng kèm decal nước...", date: "15/03/2026", body: BODY, status: "Đã đăng", author: "Ngọc Anh" },
  { slug: "huong-dan-tach-part", title: "Hướng dẫn tách part và xử lý vết cắt cho người mới chơi Gunpla", excerpt: "Chọn kìm, cắt hai lần, chà nhám: ba bước để bề mặt mô hình sạch đẹp...", date: "11/03/2026", body: BODY, status: "Đã đăng", author: "Ngọc Anh" },
  { slug: "black-friday-2026", title: "Black Friday 2026: giảm 20% toàn bộ đơn từ 500.000₫ với mã BLACKFRIDAY", excerpt: "Áp dụng đến hết 30/11/2026 cho đơn hàng online và tại cửa hàng...", date: "20/11/2026", body: BODY, status: "Lên lịch", author: "Thu Hà" },
];

/* ───────────── Khuyến mãi, đánh giá ───────────── */
export const PROMOS: Promo[] = [
  { code: "BLACKFRIDAY", type: "PERCENT", value: 20, minOrder: 500000, used: 41, limit: 200, expires: "30/11/2026", status: "Hoạt động" },
  { code: "FREESHIP", type: "FREESHIP", value: 0, minOrder: 300000, used: 128, limit: 0, expires: "31/12/2026", status: "Hoạt động" },
  { code: "NEWMEMBER50", type: "AMOUNT", value: 50000, minOrder: 400000, used: 77, limit: 0, expires: "31/12/2026", status: "Hoạt động" },
  { code: "HG10", type: "PERCENT", value: 10, minOrder: 0, used: 300, limit: 300, expires: "31/10/2026", status: "Hết hạn" },
];

const parseDate = (s: string) => {
  const [d, m, y] = s.split(" ")[0].split("/").map(Number);
  return new Date(y, m - 1, d, 23, 59);
};

/** Kiểm tra mã giảm giá — cùng luật với backend (services/promo.js) */
export function checkPromo(code: string, subtotal: number, promos: Promo[] = PROMOS) {
  const p = promos.find((x) => x.code === code.trim().toUpperCase());
  if (!p) return { ok: false as const, msg: "Mã giảm giá không tồn tại." };
  if (p.status !== "Hoạt động" || parseDate(p.expires) < new Date()) return { ok: false as const, msg: "Mã giảm giá đã hết hạn." };
  if (p.limit && p.used >= p.limit) return { ok: false as const, msg: "Mã giảm giá đã hết lượt sử dụng." };
  if (subtotal < p.minOrder) return { ok: false as const, msg: `Đơn hàng tối thiểu ${p.minOrder.toLocaleString("de-DE")}₫ để dùng mã này.` };
  const discount = p.type === "PERCENT" ? Math.round((subtotal * p.value) / 100) : p.type === "AMOUNT" ? Math.min(p.value, subtotal) : 0;
  return { ok: true as const, promo: p, discount, freeShip: p.type === "FREESHIP" };
}

export const REVIEWS: Review[] = [
  { id: 1, sku: "SN0008", user: "Hoàng Long", email: "hoanglong@gmail.com", star: 5, text: "Khớp chắc, nhựa đẹp, giao nhanh. Sẽ ủng hộ shop tiếp.", t: "20/11/2026 21:04", status: "Đã duyệt", reply: "Cảm ơn bạn đã ủng hộ LBX HOBBY!" },
  { id: 2, sku: "SN0008", user: "Lê Phương", email: "phuongle@yahoo.com", star: 4, text: "Đẹp, nhưng decal hơi khó dán.", t: "21/11/2026 10:30", status: "Đã duyệt", reply: "" },
  { id: 3, sku: "MB0355", user: "Đỗ Nam", email: "donam@gmail.com", star: 5, text: "Hàng order về đúng hẹn, hộp nguyên seal.", t: "22/11/2026 08:12", status: "Chờ duyệt", reply: "" },
  { id: 4, sku: "BDI2318", user: "Trần Khoa", email: "khoa.tran@gmail.com", star: 3, text: "Kit ổn trong tầm giá, hộp hơi móp khi nhận.", t: "18/11/2026 19:40", status: "Chờ duyệt", reply: "" },
];

/* ───────────── Đơn hàng ───────────── */
const it = (sku: string, qty = 1): OrderItem => {
  const p = PRODUCTS.find((x) => x.sku === sku)!;
  return { sku, name: p.name, price: p.price, qty };
};
type OrderSeed = Omit<Order, "total" | "log">;
const mk = (o: OrderSeed): Order => {
  const total = o.items.reduce((s, x) => s + x.price * x.qty, 0) + o.fee - o.discount;
  const log: OrderLog[] = [{ t: o.date, msg: "Đơn hàng được tạo từ website", by: "Hệ thống" }];
  if (o.paid === "Đã thanh toán" && o.payment === "VIETQR") log.push({ t: o.date, msg: `VietQR: nhận ${total.toLocaleString("de-DE")}₫`, by: "Webhook" });
  if (o.ship !== "Chờ xác nhận") log.push({ t: o.date, msg: `Trạng thái: ${o.ship}`, by: "Thu Hà" });
  return { ...o, total, log };
};
export const ORDERS: Order[] = [
  mk({ code: "WEB13531", date: "23/11/2026 10:42", customer: { name: "Hoàng Long", phone: "0901234567", email: "hoanglong@gmail.com" }, address: "45 Lê Văn Việt, TP Thủ Đức, TP Hồ Chí Minh", method: "SHIP", fee: 29000, payment: "COD", paid: "Chờ thanh toán", ship: "Chờ xác nhận", track: "", note: "Gọi trước khi giao", discount: 0, items: [it("BDI2190"), it("GH0120")] }),
  mk({ code: "WEB13530", date: "23/11/2026 09:15", customer: { name: "Trần Khoa", phone: "0988776655", email: "khoa.tran@gmail.com" }, address: "", method: "PICKUP", fee: 0, payment: "VIETQR", paid: "Đã thanh toán", ship: "Chờ xác nhận", track: "", note: "", promoCode: "NEWMEMBER50", discount: 50000, items: [it("BDI2214")] }),
  mk({ code: "WEB13529", date: "22/11/2026 20:03", customer: { name: "Lê Phương", phone: "0912003004", email: "phuongle@yahoo.com" }, address: "12 Nguyễn Trãi, Quận 1, TP Hồ Chí Minh", method: "SHIP", fee: 29000, payment: "VIETQR", paid: "Đã thanh toán", ship: "Đang xử lý", track: "", note: "", discount: 0, items: [it("PVN1968", 2)] }),
  mk({ code: "WEB13528", date: "21/11/2026 16:47", customer: { name: "Đỗ Nam", phone: "0934556677", email: "donam@gmail.com" }, address: "88 Trần Phú, Hải Châu, Đà Nẵng", method: "SHIP", fee: 39000, payment: "COD", paid: "Chờ thanh toán", ship: "Đang giao", carrier: "GHN", track: "143373099120", note: "", discount: 0, stockOut: true, items: [it("MB0341")] }),
  mk({ code: "WEB13527", date: "09/06/2026 14:22", customer: { name: "Minh Cường", phone: "0364716708", email: "khach@lbxhobby.vn" }, address: "", method: "PICKUP", fee: 0, payment: "VIETQR", paid: "Đã thanh toán", ship: "Đang xử lý", track: "", note: "", discount: 0, items: [it("BDI2318")] }),
  mk({ code: "WEB13142", date: "29/05/2026 11:05", customer: { name: "Minh Cường", phone: "0364716708", email: "khach@lbxhobby.vn" }, address: "Quận 12, TP Hồ Chí Minh", method: "SHIP", fee: 29000, payment: "VIETQR", paid: "Đã thanh toán", ship: "Đã giao hàng", carrier: "GHN", track: "143373053725", note: "", discount: 0, stockOut: true, items: [it("PVN1968")] }),
  mk({ code: "WEB13098", date: "27/05/2026 08:30", customer: { name: "Phạm Vy", phone: "0977112233", email: "vypham@gmail.com" }, address: "5 Hai Bà Trưng, Hoàn Kiếm, Hà Nội", method: "SHIP", fee: 39000, payment: "COD", paid: "Chờ thanh toán", ship: "Đã hủy", track: "", note: "Khách đổi ý", discount: 0, items: [it("BDI2318", 3)] }),
];

export const PAYMENT_LABEL = { VIETQR: "Thanh toán qua Techcombank VietQR Pro", COD: "Thanh toán khi nhận hàng (COD)" } as const;
export const METHOD_LABEL = { SHIP: "Ship tận nơi ( Toàn quốc)", PICKUP: "Nhận tại cửa hàng" } as const;

/* ───────────── Kho, nhà cung cấp ───────────── */
export const SUPPLIERS: Supplier[] = [
  { id: "ncc1", code: "NCC001", name: "Bandai Namco Vietnam (đại lý cấp 1)", contact: "Anh Tuấn", phone: "0281234567", email: "order@bnvn.vn", address: "Quận 1, TP Hồ Chí Minh", status: "Đang hợp tác" },
  { id: "ncc2", code: "NCC002", name: "SNAA Model Official Store", contact: "Ms. Lin", phone: "+8613800000000", email: "sale@snaa.cn", address: "Quảng Châu, Trung Quốc", status: "Đang hợp tác" },
  { id: "ncc3", code: "NCC003", name: "Hobby Japan Import", contact: "Chị Mai", phone: "0909888777", email: "mai@hjimport.vn", address: "Cầu Giấy, Hà Nội", status: "Ngừng hợp tác" },
];

export const STOCK_MOVES: StockMove[] = [
  { id: "m1", slip: "PN0012", t: "20/11/2026 09:00", dir: "IN", type: "Nhập mua", sku: "BDI2318", qty: 20, unitCost: 140000, note: "NCC001", by: "Văn Tài" },
  { id: "m2", slip: "PN0012", t: "20/11/2026 09:00", dir: "IN", type: "Nhập mua", sku: "BDI2190", qty: 8, unitCost: 800000, note: "NCC001", by: "Văn Tài" },
  { id: "m3", slip: "PN0013", t: "21/11/2026 14:30", dir: "IN", type: "Nhập mua", sku: "PVN1968", qty: 10, unitCost: 230000, note: "NCC002", by: "Văn Tài" },
  { id: "m4", slip: "XK3528", t: "21/11/2026 17:10", dir: "OUT", type: "Xuất bán", sku: "MB0341", qty: -1, unitCost: 5660000, note: "Đơn WEB13528", by: "Hệ thống" },
  { id: "m5", slip: "KK0004", t: "22/11/2026 18:00", dir: "ADJ", type: "Kiểm kho", sku: "GH0120", qty: -1, unitCost: 620000, note: "Lệch kiểm kê cuối tuần", by: "Văn Tài" },
];

/* ───────────── Phân quyền admin ───────────── */
export type Role = "owner" | "manager" | "sales" | "warehouse" | "editor";
export type AdminPage =
  | "dashboard" | "orders" | "products" | "categories" | "inventory" | "suppliers" | "news"
  | "customers" | "reviews" | "stores" | "promos" | "staff" | "audit" | "profile";

export const ROLES: Record<Role, { label: string; pages: AdminPage[] }> = {
  owner: { label: "Chủ shop", pages: ["dashboard", "orders", "products", "categories", "inventory", "suppliers", "news", "customers", "reviews", "stores", "promos", "staff", "audit", "profile"] },
  manager: { label: "Quản lý", pages: ["dashboard", "orders", "products", "categories", "inventory", "suppliers", "news", "customers", "reviews", "stores", "promos", "audit", "profile"] },
  sales: { label: "Nhân viên bán hàng", pages: ["dashboard", "orders", "customers", "reviews", "promos", "profile"] },
  warehouse: { label: "Kho / giao hàng", pages: ["orders", "products", "categories", "inventory", "suppliers", "profile"] },
  editor: { label: "Biên tập tin tức", pages: ["news", "stores", "profile"] },
};

export type Staff = { id: string; name: string; email: string; phone: string; role: Role; active: boolean };
export const STAFF: Staff[] = [
  { id: "u1", name: "Minh Cường", email: "owner@lbxhobby.vn", phone: "0326186094", role: "owner", active: true },
  { id: "u2", name: "Thu Hà", email: "quanly@lbxhobby.vn", phone: "0358048604", role: "manager", active: true },
  { id: "u3", name: "Quốc Bảo", email: "banhang@lbxhobby.vn", phone: "0396595604", role: "sales", active: true },
  { id: "u4", name: "Văn Tài", email: "kho@lbxhobby.vn", phone: "0912345678", role: "warehouse", active: true },
  { id: "u5", name: "Ngọc Anh", email: "bientap@lbxhobby.vn", phone: "0987654321", role: "editor", active: true },
];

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

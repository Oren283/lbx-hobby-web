// Nạp dữ liệu mẫu (port từ admin/lib/data.ts) vào MongoDB. CHẠY LẠI SẼ XÓA dữ liệu các collection bên dưới.
// Dùng: npm run seed
import { connectDB, disconnectDB } from "../src/config/db.js";
import { Category } from "../src/modules/categories/category.model.js";
import { Product } from "../src/modules/products/product.model.js";
import { Staff } from "../src/modules/staff/staff.model.js";
import { Customer } from "../src/modules/customers/customer.model.js";
import { RefreshToken } from "../src/modules/auth/refreshToken.model.js";
import { Store } from "../src/modules/stores/store.model.js";
import { Promo } from "../src/modules/promos/promo.model.js";
import { Order } from "../src/modules/orders/order.model.js";
import { PaymentEvent } from "../src/modules/orders/paymentEvent.model.js";
import { StockMove } from "../src/modules/inventory/stockMove.model.js";
import { Counter } from "../src/modules/counters/counter.service.js";
import { AuditLog } from "../src/modules/audit/auditLog.model.js";
import { Supplier } from "../src/modules/suppliers/supplier.model.js";
import { Post } from "../src/modules/posts/post.model.js";
import { Review } from "../src/modules/reviews/review.model.js";
import { ReturnRequest } from "../src/modules/returns/return.model.js";
import { recomputeRating } from "../src/modules/reviews/review.service.js";
import { BranchStock } from "../src/modules/branches/branchStock.model.js";
import { StockTransfer } from "../src/modules/branches/stockTransfer.model.js";
import { transferStock } from "../src/modules/branches/branch.service.js";
import { PaymentTransaction } from "../src/modules/payments/paymentTransaction.model.js";
import { WebhookLog } from "../src/modules/payments/webhookLog.model.js";
import { Preorder } from "../src/modules/preorders/preorder.model.js";
import { migratePayments, migratePreorders } from "../src/config/migrations.modules.js";
import { slugify } from "../src/utils/slugify.js";
import { vnd } from "../src/utils/format.js";

const CATEGORIES = [
  { key: "c1", slug: "bandai-hobby", name: "BANDAI HOBBY", showInMenu: true },
  { key: "c2", slug: "hg", name: "HG ( High Grade ) Bandai", parent: "c1", showInMenu: true },
  { key: "c3", slug: "rg", name: "RG ( Real Grade ) Bandai", parent: "c1", showInMenu: true },
  { key: "c4", slug: "mg", name: "MG ( Master Grade ) Bandai", parent: "c1", showInMenu: true },
  { key: "c5", slug: "pg", name: "PG ( Perfect Grade ) Bandai", parent: "c1", showInMenu: true },
  { key: "c6", slug: "mgsd", name: "MGSD ( Master Grade SD )", parent: "c1", showInMenu: true },
  { key: "c7", slug: "mgex", name: "MGEX ( Master Grade Extreme )", parent: "c1", showInMenu: false, showOnHome: true },
  { key: "c8", slug: "metal-build", name: "METAL BUILD ( Mô Hình Lắp Sẵn )", showInMenu: true },
  { key: "c9", slug: "model-kit", name: "MODEL KIT ( Mô Hình Lắp Ráp TQ )", showInMenu: true },
  { key: "c10", slug: "snaa", name: "SNAA", parent: "c9", showInMenu: true },
  { key: "c11", slug: "in-era", name: "In Era +", parent: "c9", showInMenu: true },
  { key: "c12", slug: "cangdao", name: "CANGDAO", parent: "c9", showInMenu: true },
  { key: "c13", slug: "dung-cu", name: "Dụng Cụ Hỗ Trợ", showInMenu: true },
  { key: "c14", slug: "action-figures", name: "ACTION FIGURES", showInMenu: true },
];

// [sku, name, brand, category, price, oldPrice, stock, sold, flag]
const PRODUCTS = [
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

const STAFF = [
  { name: "Minh Cường", email: "owner@lbxhobby.vn", phone: "0326186094", role: "owner" },
  { name: "Thu Hà", email: "quanly@lbxhobby.vn", phone: "0358048604", role: "manager" },
  { name: "Quốc Bảo", email: "banhang@lbxhobby.vn", phone: "0396595604", role: "sales" },
  { name: "Văn Tài", email: "kho@lbxhobby.vn", phone: "0912345678", role: "warehouse" },
  { name: "Ngọc Anh", email: "bientap@lbxhobby.vn", phone: "0987654321", role: "editor" },
];

const SUPPLIERS = [
  { code: "NCC001", name: "Bandai Namco Vietnam (đại lý cấp 1)", contact: "Anh Tuấn", phone: "0281234567", email: "order@bnvn.vn", address: "Quận 1, TP Hồ Chí Minh", status: "ACTIVE" },
  { code: "NCC002", name: "SNAA Model Official Store", contact: "Ms. Lin", phone: "+8613800000000", email: "sale@snaa.cn", address: "Quảng Châu, Trung Quốc", status: "ACTIVE" },
  { code: "NCC003", name: "Hobby Japan Import", contact: "Chị Mai", phone: "0909888777", email: "mai@hjimport.vn", address: "Cầu Giấy, Hà Nội", status: "INACTIVE" },
];

// Thẻ kho mẫu (admin/lib/data.ts STOCK_MOVES): [slip, "dd/mm/yyyy hh:mm", dir, type, sku, qty, unitCost, note, by, orderCode?]
const STOCK_MOVES = [
  ["PN0012", "20/11/2026 09:00", "IN", "PURCHASE", "BDI2318", 20, 140000, "NCC001", "Văn Tài"],
  ["PN0012", "20/11/2026 09:00", "IN", "PURCHASE", "BDI2190", 8, 800000, "NCC001", "Văn Tài"],
  ["PN0013", "21/11/2026 14:30", "IN", "PURCHASE", "PVN1968", 10, 230000, "NCC002", "Văn Tài"],
  ["XK3528", "21/11/2026 17:10", "OUT", "SALE", "MB0341", -1, 5660000, "Đơn WEB13528", "Hệ thống", "WEB13528"],
  ["KK0004", "22/11/2026 18:00", "ADJ", "STOCKTAKE", "GH0120", -1, 620000, "Lệch kiểm kê cuối tuần", "Văn Tài"],
];

// Tin tức mẫu (client/lib/data.ts POSTS): [slug, title, excerpt, "dd/mm/yyyy", status, author]
const BODY = [
  "Dòng G Frame FA tiếp tục trở lại với ba mẫu mới, phát hành tháng 3 tại các cửa hàng bán lẻ và trên kênh trực tuyến của Bandai.",
  "Mỗi hộp gồm phần khung (Frame) có khớp cử động và phần giáp (Armor) gắn ngoài, cho phép phối nhiều tư thế trưng bày.",
  "LBX HOBBY nhận đặt trước tại cả ba chi nhánh và trên website. Khách đặt trước được giữ giá và nhận hàng sớm nhất khi hàng về.",
];
const POSTS = [
  ["g-frame-fa-09", "\"Mobile Suit Gundam G Frame FA 09\" ra mắt vào ngày 16 tháng 3! Xuất hiện Ξ Gundam, GFreD và Zaku II", "Dòng G Frame FA tiếp tục trở lại với ba mẫu mới, phát hành tháng 3 tại các cửa hàng...", "17/03/2026", "PUBLISHED", "Ngọc Anh"],
  ["metal-build-dynames-saga", "METAL BUILD Gundam Dynames Saga mở đặt trước, có hàng sau 10 - 15 ngày", "Phiên bản Saga với lớp sơn mới và bộ vũ khí GN Sniper Rifle cải tiến...", "16/03/2026", "PUBLISHED", "Ngọc Anh"],
  ["snaa-sc-010-galahad", "SNAA SC-010 Furious Warhammer Galahad: mẫu kit Trung Quốc đáng chú ý tháng này", "Tỷ lệ 1/144, khung trong suốt, tặng kèm decal nước...", "15/03/2026", "PUBLISHED", "Ngọc Anh"],
  ["huong-dan-tach-part", "Hướng dẫn tách part và xử lý vết cắt cho người mới chơi Gunpla", "Chọn kìm, cắt hai lần, chà nhám: ba bước để bề mặt mô hình sạch đẹp...", "11/03/2026", "PUBLISHED", "Ngọc Anh"],
  ["black-friday-2026", "Black Friday 2026: giảm 20% toàn bộ đơn từ 500.000₫ với mã BLACKFRIDAY", "Áp dụng đến hết 30/11/2026 cho đơn hàng online và tại cửa hàng...", "20/11/2026", "SCHEDULED", "Thu Hà"],
];

// Đánh giá mẫu: [sku, user, email, star, text, "dd/mm/yyyy hh:mm", status, reply]
const REVIEWS = [
  ["SN0008", "Hoàng Long", "hoanglong@gmail.com", 5, "Khớp chắc, nhựa đẹp, giao nhanh. Sẽ ủng hộ shop tiếp.", "20/11/2026 21:04", "APPROVED", "Cảm ơn bạn đã ủng hộ LBX HOBBY!"],
  ["SN0008", "Lê Phương", "phuongle@yahoo.com", 4, "Đẹp, nhưng decal hơi khó dán.", "21/11/2026 10:30", "APPROVED", ""],
  ["MB0355", "Đỗ Nam", "donam@gmail.com", 5, "Hàng order về đúng hẹn, hộp nguyên seal.", "22/11/2026 08:12", "APPROVED", ""],
  ["BDI2318", "Trần Khoa", "khoa.tran@gmail.com", 3, "Kit ổn trong tầm giá, hộp hơi móp khi nhận.", "18/11/2026 19:40", "APPROVED", ""],
];

const STORES = [
  { name: "Chi nhánh Đống Đa", province: "Hà Nội", address: "Số 1 Ngõ 81 Hoàng Cầu, Phường Đống Đa, Thành Phố Hà Nội", phone: "0326186094", mapQuery: "Số 1 Ngõ 81 Hoàng Cầu, Đống Đa, Hà Nội" },
  { name: "Chi nhánh Phú Nhuận", province: "Hồ Chí Minh", address: "Số 167 Thích Quảng Đức, Phường Đức Nhuận, Thành Phố Hồ Chí Minh", phone: "0358048604", mapQuery: "167 Thích Quảng Đức, Phú Nhuận, Hồ Chí Minh" },
  { name: "Chi nhánh Quận 7", province: "Hồ Chí Minh", address: "Số 185 Nguyễn Thị Thập, Phường Tân Mỹ, Thành Phố Hồ Chí Minh", phone: "0396595604", mapQuery: "185 Nguyễn Thị Thập, Quận 7, Hồ Chí Minh" },
];

const PROMOS = [
  { code: "BLACKFRIDAY", type: "PERCENT", value: 20, minOrder: 500000, used: 41, limit: 200, expiresAt: "2026-11-30", status: "ACTIVE" },
  { code: "FREESHIP", type: "FREESHIP", value: 0, minOrder: 300000, used: 128, limit: 0, expiresAt: "2026-12-31", status: "ACTIVE" },
  { code: "NEWMEMBER50", type: "AMOUNT", value: 50000, minOrder: 400000, used: 77, limit: 0, expiresAt: "2026-12-31", status: "ACTIVE" },
  { code: "HG10", type: "PERCENT", value: 10, minOrder: 0, used: 300, limit: 300, expiresAt: "2026-10-31", status: "EXPIRED" },
];

// Đơn mẫu (admin/lib/data.ts ORDERS). [code, "dd/mm/yyyy hh:mm", customer, method, address, province, fee, payment, paid, ship, items, extra]
const C = {
  long: { name: "Hoàng Long", phone: "0901234567", email: "hoanglong@gmail.com" },
  khoa: { name: "Trần Khoa", phone: "0988776655", email: "khoa.tran@gmail.com" },
  phuong: { name: "Lê Phương", phone: "0912003004", email: "phuongle@yahoo.com" },
  nam: { name: "Đỗ Nam", phone: "0934556677", email: "donam@gmail.com" },
  cuong: { name: "Minh Cường", phone: "0364716708", email: "khach@lbxhobby.vn" },
  vy: { name: "Phạm Vy", phone: "0977112233", email: "vypham@gmail.com" },
};
const ORDERS = [
  ["WEB13531", "23/11/2026 10:42", C.long, "SHIP", "45 Lê Văn Việt, TP Thủ Đức, TP Hồ Chí Minh", "TP Hồ Chí Minh", 29000, "COD", "UNPAID", "PENDING", [["BDI2190", 1], ["GH0120", 1]], { note: "Gọi trước khi giao" }],
  ["WEB13530", "23/11/2026 09:15", C.khoa, "PICKUP", "", "", 0, "VIETQR", "PAID", "PENDING", [["BDI2214", 1]], { promoCode: "NEWMEMBER50", discount: 50000, store: 1 }],
  ["WEB13529", "22/11/2026 20:03", C.phuong, "SHIP", "12 Nguyễn Trãi, Quận 1, TP Hồ Chí Minh", "TP Hồ Chí Minh", 29000, "VIETQR", "PAID", "PROCESSING", [["PVN1968", 2]], {}],
  ["WEB13528", "21/11/2026 16:47", C.nam, "SHIP", "88 Trần Phú, Hải Châu, Đà Nẵng", "Đà Nẵng", 39000, "COD", "UNPAID", "SHIPPING", [["MB0341", 1]], { carrier: "GHN", track: "143373099120", stockOut: true }],
  ["WEB13527", "09/06/2026 14:22", C.cuong, "PICKUP", "", "", 0, "VIETQR", "PAID", "PROCESSING", [["BDI2318", 1]], { store: 0 }],
  ["WEB13142", "29/05/2026 11:05", C.cuong, "SHIP", "Quận 12, TP Hồ Chí Minh", "TP Hồ Chí Minh", 29000, "VIETQR", "PAID", "DELIVERED", [["PVN1968", 1]], { carrier: "GHN", track: "143373053725", stockOut: true }],
  ["WEB13098", "27/05/2026 08:30", C.vy, "SHIP", "5 Hai Bà Trưng, Hoàn Kiếm, Hà Nội", "Hà Nội", 39000, "COD", "UNPAID", "CANCELLED", [["BDI2318", 3]], { note: "Khách đổi ý", cancelReason: "Khách đổi ý" }],
];
const SHIP_VI = { PROCESSING: "Đang xử lý", SHIPPING: "Đang giao", DELIVERED: "Đã giao hàng", CANCELLED: "Đã hủy" };
const vnDate = (s) => {
  const [d, m, rest] = s.split("/");
  const [y, hm] = rest.split(" ");
  return new Date(`${y}-${m}-${d}T${hm}:00+07:00`);
};

// Khung đặc điểm demo (trước đây viết cứng trên trang sản phẩm); admin sửa từng sản phẩm.
const DEMO_FEATURES = [
  "Mô hình chưa được lắp ráp; bạn cần lắp theo sách hướng dẫn",
  "Sản phẩm gồm nhiều part, cần có dụng cụ để tách",
  "Là mô hình Action: có khả năng thay đổi nhiều tư thế; trưng bày hoặc pose dáng chụp ảnh",
  "Mô hình được lắp theo kiểu bấm khớp; không phải dùng keo dán",
];
const DEMO_SPECS = [
  { label: "Chất liệu", value: "ABS, PVC" },
  { label: "Chiều cao", value: "Khoảng 180mm" },
  { label: "Phụ kiện", value: "Vũ khí, tay thay thế, đế trưng bày" },
];

async function main() {
  await connectDB();
  await Promise.all(
    [Category, Product, Staff, Customer, RefreshToken, Store, Promo, Order, PaymentEvent, StockMove, Counter, AuditLog, Supplier, Post, Review,
      BranchStock, StockTransfer, PaymentTransaction, WebhookLog, Preorder, ReturnRequest].map((M) => M.deleteMany({})),
  );

  // Danh mục: tạo gốc trước, con sau để có _id của cha
  const ids = {};
  for (const [i, c] of CATEGORIES.entries()) {
    const doc = await Category.create({ slug: c.slug, name: c.name, parent: c.parent ? ids[c.parent] : null, visible: true, showInMenu: c.showInMenu, showOnHome: c.showOnHome ?? !c.parent, sortOrder: i });
    ids[c.key] = doc._id;
  }

  for (const [sku, name, brand, category, price, oldPrice, stock, sold, flag] of PRODUCTS) {
    await Product.create({
      sku,
      slug: `${slugify(name).slice(0, 80)}-${sku.toLowerCase()}`,
      name,
      brand,
      category,
      price,
      oldPrice: oldPrice || null,
      cost: Math.round((price * 0.7) / 1000) * 1000,
      stock,
      minStock: 3,
      status: sku === "MGX0001" ? "HIDDEN" : "ACTIVE",
      sold,
      featured: flag === "featured",
      newArrival: flag === "new", // API: isNew
      isPreorder: name.includes("HÀNG ORDER"),
      features: DEMO_FEATURES,
      specs: DEMO_SPECS,
      // Demo đặt cọc (API.md §8.17): ~30% giá, phát hành 3 tháng sau
      ...(name.includes("HÀNG ORDER") ? { deposit: Math.round((price * 0.3) / 1000) * 1000, releaseDate: new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 7) } : {}),
    });
  }

  for (const s of STAFF) {
    const doc = new Staff(s);
    await doc.setPassword("admin123");
    await doc.save();
  }

  const customer = new Customer({ name: "Khách Demo", email: "khach@lbxhobby.vn", phone: "0364716708" });
  await customer.setPassword("12345678");
  await customer.save();

  // Chi nhánh: tạo lần lượt để createdAt tăng dần (chi nhánh đầu tiên là chi nhánh mặc định, API.md §8.21)
  const stores = [];
  for (const s of STORES) stores.push(await Store.create({ ...s, status: "OPEN" }));
  // Tồn theo chi nhánh: chia tồn của mỗi sản phẩm ~50% / 30% / 20% (tổng = product.stock)
  for (const p of await Product.find({ stock: { $gt: 0 } })) {
    const a = Math.ceil(p.stock * 0.5);
    const b = Math.min(p.stock - a, Math.ceil(p.stock * 0.3));
    const parts = [a, b, p.stock - a - b];
    await BranchStock.insertMany(parts.map((qty, i) => ({ sku: p.sku, storeId: stores[i]._id, qty })).filter((x) => x.qty > 0));
  }
  await Promo.insertMany(PROMOS.map((p) => ({ ...p, expiresAt: new Date(p.expiresAt) })));

  const productBySku = new Map((await Product.find()).map((p) => [p.sku, p]));
  for (const [code, date, customer, method, address, province, fee, payment, paid, ship, lines, x] of ORDERS) {
    const t = vnDate(date);
    const items = lines.map(([sku, qty]) => ({ sku, qty, name: productBySku.get(sku).name, price: productBySku.get(sku).price }));
    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    const discount = x.discount ?? 0;
    const total = Math.max(0, subtotal - discount) + fee;
    const log = [{ t, msg: "Đơn hàng được tạo từ website", by: "Hệ thống" }];
    if (paid === "PAID" && payment === "VIETQR") log.push({ t, msg: `VietQR: nhận ${vnd(total)}₫`, by: "Webhook" });
    if (ship !== "PENDING") log.push({ t, msg: `Trạng thái: ${SHIP_VI[ship]}`, by: "Thu Hà" });
    await Order.create({
      code, customer, method, address, province, payment, paid, ship, items, subtotal, discount, fee, total, log,
      storeId: x.store != null ? stores[x.store]._id : undefined,
      carrier: x.carrier, track: x.track ?? "", note: x.note ?? "", promoCode: x.promoCode,
      stockOut: x.stockOut ?? false, cancelReason: x.cancelReason,
      createdAt: t, updatedAt: t,
    });
  }
  // §8.6: mã đơn tiếp theo là WEB13532
  await Counter.create({ _id: "order", seq: 13531 });

  const suppliers = await Supplier.insertMany(SUPPLIERS);
  const supplierByCode = new Map(suppliers.map((s) => [s.code, s._id]));
  for (const [slip, date, dir, type, sku, qty, unitCost, note, by, orderCode] of STOCK_MOVES) {
    const t = vnDate(date);
    await StockMove.create({ slip, dir, type, sku, qty, unitCost, note, by, orderCode, supplierId: supplierByCode.get(note), storeId: stores[0]._id, createdAt: t });
  }
  // Số phiếu tiếp theo nối tiếp dữ liệu mẫu: PN0014, XK3529, KK0005, TH0001, NCC004
  for (const [slug, title, excerpt, date, status, author] of POSTS) {
    await Post.create({ slug, title, excerpt, body: BODY, status, author, publishAt: vnDate(`${date} 09:00`) });
  }
  for (const [sku, user, email, star, text, date, status, reply] of REVIEWS) {
    const t = vnDate(date);
    await Review.create({ sku, user, email, star, text, status, reply, createdAt: t, updatedAt: t });
  }
  for (const sku of new Set(REVIEWS.map((r) => r[0]))) await recomputeRating(sku);

  await Counter.insertMany([
    { _id: "PN", seq: 13 },
    { _id: "XK", seq: 3528 },
    { _id: "KK", seq: 4 },
    { _id: "NCC", seq: 3 },
  ]);

  // Module mới: giao dịch thanh toán từ các đơn mẫu, đợt đặt trước cho hàng ORDER có cọc, một phiếu chuyển kho mẫu
  const pay = await migratePayments();
  const pre = await migratePreorders();
  await Preorder.updateOne({ sku: "MB0355" }, { $set: { slots: 20, cancelPolicy: { refundPercent: 50, note: "Hủy trước khi hàng về hoàn 50% cọc; hàng đã về không hoàn cọc." } } });
  await Preorder.updateOne({ sku: "MB0322" }, { $set: { slots: 5, cancelPolicy: { refundPercent: 100, note: "Hoàn toàn bộ cọc nếu NCC trễ hẹn quá 30 ngày." } } });
  const tr = await transferStock({ fromStoreId: stores[0]._id, toStoreId: stores[1]._id, lines: [{ sku: "BDI2318", qty: 2 }], note: "Bổ sung hàng trưng bày" }, { name: "Văn Tài" });

  console.log(`✅ Seed xong: ${CATEGORIES.length} danh mục, ${PRODUCTS.length} sản phẩm, ${STAFF.length} nhân viên (admin123), 1 khách (khach@lbxhobby.vn / 12345678), ${STORES.length} chi nhánh, ${PROMOS.length} mã giảm giá, ${ORDERS.length} đơn hàng, ${SUPPLIERS.length} nhà cung cấp, ${STOCK_MOVES.length} phiếu kho, ${POSTS.length} bài viết, ${REVIEWS.length} đánh giá, ${pay.created} giao dịch thanh toán, ${pre.created} đợt đặt trước, phiếu chuyển kho ${tr.slip}`);
  await disconnectDB();
}

main().catch(async (err) => {
  console.error("❌ Seed lỗi:", err);
  await disconnectDB();
  process.exit(1);
});

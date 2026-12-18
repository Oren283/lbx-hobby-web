// Tool Router của LBX Bot (API.md §6.8): luật cố định, không gọi Gemini. Từ ý định + câu của khách, chọn công cụ
// PHẢI chạy trước khi hỏi Gemini và tách tham số (giá, còn hàng, tỷ lệ, thuộc tính). Kết quả được đưa sẵn cho model,
// nên câu trả lời luôn dựa trên dữ liệu thật dù model có tự gọi công cụ hay không.

/** Không dấu, chữ thường, giữ số, "/", "." và "," (để đọc giá, tỷ lệ). */
const fold = (s) =>
  ` ${String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9/.,;]+/g, " ")
    .replace(/(\d+) ?(tr|trieu|cu) ?(\d)\b/g, "$1.$3 trieu") // "1tr5" = 1,5 triệu
    .replace(/\s+/g, " ")
    .trim()} `;

const UNIT = "(trieu|tr|cu|k|nghin|ngan|dong|d|vnd)?";
const NUM = "(\\d+(?:[.,]\\d+)*)";

/** "3" + "trieu" → 3.000.000; "500" + "k" → 500.000; "1.500.000" → 1.500.000; số nhỏ không đơn vị = triệu. */
function amount(raw, unit) {
  const n = /^\d{1,3}([.,]\d{3})+$/.test(raw) ? Number(raw.replace(/[.,]/g, "")) : Number(raw.replace(",", "."));
  if (!Number.isFinite(n)) return undefined;
  if (["trieu", "tr", "cu"].includes(unit)) return Math.round(n * 1e6);
  if (["k", "nghin", "ngan"].includes(unit)) return Math.round(n * 1e3);
  return n >= 1000 ? Math.round(n) : Math.round(n * 1e6);
}

const PRICE_RULES = [
  { re: new RegExp(` (?:tu|trong khoang|khoang tu) ${NUM} ?${UNIT} ?(?:den|toi|-|~) ?${NUM} ?${UNIT} `), set: (m) => ({ minPrice: amount(m[1], m[2] || m[4]), maxPrice: amount(m[3], m[4] || m[2]) }) },
  { re: new RegExp(` (?:duoi|nho hon|toi da|khong qua|it hon|re hon|thap hon|<) ${NUM} ?${UNIT} `), set: (m) => ({ maxPrice: amount(m[1], m[2]) }) },
  { re: new RegExp(` (?:tren|lon hon|hon|it nhat|toi thieu|>) ${NUM} ?${UNIT} `), set: (m) => ({ minPrice: amount(m[1], m[2]) }) },
  { re: new RegExp(` (?:khoang|tam|tam gia|co|gia) ${NUM} ?(trieu|tr|cu|k|nghin|ngan) `), set: (m) => { const v = amount(m[1], m[2]); return { minPrice: Math.round(v * 0.8), maxPrice: Math.round(v * 1.2) }; } },
];
const STOCK_RE = / (con hang|co san hang|hang co san|san hang|dang co hang) /;
const BEGINNER_RE = / (nguoi moi|moi choi|moi bat dau|lan dau|de lap|newbie|nhap mon|chua lap bao gio) /;

/**
 * Bộ lọc đọc được từ câu: khoảng giá, chỉ hàng còn, người mới.
 * @returns {{ minPrice?: number, maxPrice?: number, inStock?: true, nguoiMoi?: true, priceText: string[] }}
 */
export function parseFilters(text) {
  const t = fold(text);
  const out = { priceText: [] };
  for (const rule of PRICE_RULES) {
    const m = rule.re.exec(t);
    if (!m) continue;
    const v = rule.set(m);
    for (const [k, x] of Object.entries(v)) if (Number.isFinite(x) && out[k] === undefined) out[k] = x;
    out.priceText.push(m[0].trim());
    break; // một cách nói giá là đủ (khoảng "từ … đến …" đứng trước)
  }
  if (STOCK_RE.test(t)) out.inStock = true;
  if (BEGINNER_RE.test(t)) out.nguoiMoi = true;
  return out;
}

/** Từ gợi ý một cụm là THUỘC TÍNH sản phẩm (không phải tên mẫu). */
const CUE = / (xuat xu|san xuat|nhat ban|trung quoc|chat lieu|nhua|abs|pvc|kim loai|hop kim|khung|xuong|ty le|ti le|scale|1\/\d+|cao|kich thuoc|chieu|trong luong|led|den|khop|cu dong|phu kien|decal|sticker|mau sac|son|keo|grade|series|dong san pham|phien ban|gioi han|limited|lap san|lap rap san|rap san|hoan thien|thanh pham|khong can lap|da lap|do tuoi|hop|box|phan loai|model kit|action figure|bien hinh|bien doi|bien dang|doi dang|chuyen dang|hinh dang|che do|transform\w*) /;
/** Từ hỏi / từ đệm ở đầu và cuối một cụm. */
const LEAD = /^(cho (minh|em|toi|anh|chi) (hoi|xem|tim)?|minh|em|toi|shop|ben (shop|minh)|ban|co|con|tim|muon|can|mua|loai|nhung|cac|mo hinh|mau|san pham|bo|cai|do choi|nao|gi|ma|thi|la|duoc|gia|hien|dang|ban|hang)( |$)/;
const TRAIL = /( |^)(khong|ko|k|a|ah|vay|nhi|nhe|chu|the|nao|gi|nhat|ha|hong|hok|di|ban oi|shop oi|ak|z|ne|ko a|duoc khong)$/;

/**
 * Các cụm thuộc tính trong câu (không dấu), vd. "Có mô hình nào có khung xương hợp kim, tỷ lệ 1/100, giá dưới 3 triệu không?"
 * → ["khung xuong hop kim", "1/100"]. Bỏ phần giá, "còn hàng", từ hỏi; chỉ giữ cụm có từ gợi ý thuộc tính.
 */
export function extractAttributes(text) {
  let t = fold(text);
  for (const p of parseFilters(text).priceText) t = t.replace(` ${p} `, " , ");
  t = t.replace(STOCK_RE, " , ");
  const out = [];
  for (let seg of t.split(/[,;]| va | voi | kem | nao co | co the | ma co /)) {
    seg = seg.replace(/[.,;]/g, " ").replace(/\s+/g, " ").trim();
    for (let prev = ""; prev !== seg; ) {
      prev = seg;
      seg = seg.replace(LEAD, "").replace(TRAIL, "").trim();
    }
    if (seg.length < 2 || !CUE.test(` ${seg} `)) continue;
    // "ty le 1/100" → "1/100": nhãn tỷ lệ admin có thể ghi "Tỷ lệ" hay "Scale"
    const scale = / (1\/\d+) /.exec(` ${seg} `);
    const v = scale ? scale[1] : seg;
    if (!out.includes(v)) out.push(v);
  }
  return out.slice(0, 5);
}

/** Từ đệm của câu chỉ thu hẹp điều kiện ("tài chính cỡ dưới 2tr thôi", "còn hàng thì sao"). */
const REFINE_FILLER = / (tai chinh|ngan sach|tam gia|tam|co|khoang|gia|tien|thi|sao|the nao|vay|con|mau|nao|loai|minh|em|toi|chi|shop|ban|oi|co khong|khong|ko|k|nhe|nha|a|thoi|duoc|chu|nhi|nua|trong|tren|duoi|tam do|muc|it|re|hon|cho|xem|di|ne|z|ha|hong|do|nhung|cac) /g;

/**
 * Câu chỉ đổi giá (kèm "còn hàng" nếu có), không nêu chủ đề mới ("tài chính cỡ dưới 2tr", "dưới 1 triệu còn hàng thôi"): khách đang THU HẸP câu trước,
 * nên phải giữ chủ đề cũ (vd. "mô hình biến hình") chứ không gợi ý chung theo giá.
 */
export function refinesPrevious(text) {
  const f = parseFilters(text);
  // Phải có giá: "còn hàng không?" là hỏi tồn kho mẫu đang hiện, không phải thu hẹp
  if (f.minPrice === undefined && f.maxPrice === undefined) return false;
  let t = fold(text);
  for (const p of f.priceText) t = t.replace(` ${p} `, " ");
  t = t.replace(STOCK_RE, " ").replace(/[.,;]/g, " ").replace(/\s+/g, " ");
  for (let prev = ""; prev !== t; ) {
    prev = t;
    t = t.replace(REFINE_FILLER, " ").replace(/\s+/g, " ");
  }
  return !t.trim();
}

/** Ý định có thể là tìm theo thuộc tính khi câu nêu thuộc tính. */
const ATTRIBUTE_INTENTS = new Set(["dac_diem", "ngan_sach", "nguoi_moi", "tim_kiem", "moi", "ban_chay", "khac"]);
/** Ý định tìm mẫu mà câu sau có thể thu hẹp bằng giá. */
const REFINABLE = new Set([...ATTRIBUTE_INTENTS, "dat_truoc"].filter((id) => id !== "khac"));
/** Câu `text` chỉ thu hẹp giá của câu tìm mẫu trước (ý định `previousIntent`). */
export const refinesSearch = (text, previousIntent) => REFINABLE.has(previousIntent) && refinesPrevious(text);

/** Các hàm router có thể chạy (admin hiển thị). */
export const ROUTED = new Set(["tim_theo_dac_diem", "goi_y_san_pham", "chi_tiet_san_pham", "san_pham_flash_sale", "ma_giam_gia", "don_hang_cua_toi", "thanh_toan_don_hang", "chinh_sach", "danh_sach_cua_hang", "tim_san_pham", "kiem_tra_ton_kho", "san_pham_tuong_tu", "so_sanh_san_pham"]);

const PAYMENT_RE = / (thanh toan|tien|coc|chuyen khoan|vnpay|tra (them|not|tien)|con thieu|da nhan|hoan tien) /;
/** Câu ngắn (bỏ từ đệm) chỉ hỏi về mẫu đang hiện, không nêu mẫu khác. */
const aboutShown = (text, intent) => intent.followUp || fold(text).replace(/ (con|hang|khong|ko|co|san|nua|a|vay|nhi|mau|nay|do|kia|tuong|tu|giong|chi|tiet|thong|so|thay|the|cho|minh|em|shop|bao|nhieu|gia|ban|cai|nao|ra|sao) /g, " ").trim().split(" ").filter(Boolean).length <= 1;

/**
 * Công cụ bắt buộc chạy cho câu này. `fallback`: chạy thêm khi kết quả rỗng (total = 0).
 * @param {{ id: string, followUp: boolean }} intent
 * @param {string} text câu mới nhất của khách
 * @param {{ lastShown?: {sku: string}[], image?: boolean, previous?: { text: string, intent: { id: string, followUp: boolean } } }} [opts]
 *   previous: câu trước của khách và ý định của nó; topic: (nội bộ) câu mang chủ đề khi câu này chỉ thu hẹp giá
 * @returns {{ name: string, args: object, fallback?: { name: string, args: object } }[]}
 */
export function planTools(intent, text, { lastShown = [], image = false, previous, topic } = {}) {
  if (image) return [];
  // Câu chỉ thu hẹp giá của câu tìm mẫu trước ("mô hình biến hình" → "tài chính cỡ dưới 2tr"): lập kế hoạch như câu
  // trước + giá mới, không gợi ý chung theo giá (lạc chủ đề). Chủ đề không tách được thành thuộc tính (vd. "biến hình")
  // → không chạy trước gì, model tự tìm theo chủ đề cũ.
  if (previous?.text && refinesSearch(text, previous.intent?.id)) {
    return planTools(previous.intent, text, { lastShown, topic: previous.text }); // giá lấy từ câu mới, chủ đề từ câu trước
  }
  const f = parseFilters(text);
  if (topic && BEGINNER_RE.test(fold(topic))) f.nguoiMoi = true;
  const price = { ...(f.minPrice !== undefined ? { minPrice: f.minPrice } : {}), ...(f.maxPrice !== undefined ? { maxPrice: f.maxPrice } : {}) };
  const stock = f.inStock ? { inStock: true } : {};
  const shown = lastShown[0]?.sku;
  // Câu có thuộc tính rõ ràng (khung hợp kim, tỷ lệ 1/100, lắp sẵn…) thì tìm theo thuộc tính, kể cả khi luật ý định
  // bắt trúng phần giá trước ("… dưới 3 triệu" = ngan_sach); không mẫu nào đủ thì gợi ý cùng tầm giá.
  const attrs = ATTRIBUTE_INTENTS.has(intent.id) ? extractAttributes(topic ?? text) : [];
  if (attrs.length) {
    return [{ name: "tim_theo_dac_diem", args: { danhSachDacDiem: attrs, ...price, ...stock }, fallback: { name: "goi_y_san_pham", args: { ...price, ...(f.nguoiMoi ? { nguoiMoi: true } : {}) } } }];
  }
  switch (intent.id) {
    case "dac_diem":
      return shown ? [{ name: "chi_tiet_san_pham", args: { q: shown } }] : [];
    case "ngan_sach":
      return Object.keys(price).length ? [{ name: "goi_y_san_pham", args: { ...price, ...(f.nguoiMoi ? { nguoiMoi: true } : {}) } }] : [];
    case "nguoi_moi":
      return [{ name: "goi_y_san_pham", args: { ...price, nguoiMoi: true } }];
    case "khuyen_mai":
      return [{ name: "san_pham_flash_sale", args: {} }, { name: "ma_giam_gia", args: {} }];
    case "don_hang": {
      const code = /\b(web\d+)\b/i.exec(text)?.[1]?.toUpperCase();
      return [{ name: "don_hang_cua_toi", args: {} }, ...(PAYMENT_RE.test(fold(text)) ? [{ name: "thanh_toan_don_hang", args: code ? { maDon: code } : {} }] : [])];
    }
    case "chinh_sach":
      return [{ name: "chinh_sach", args: { chuDe: String(text).slice(0, 200) } }];
    case "cua_hang":
      return [{ name: "danh_sach_cua_hang", args: {} }];
    case "moi":
      return [{ name: "tim_san_pham", args: { sort: "newest", ...price, ...stock } }];
    case "ban_chay":
      return [{ name: "tim_san_pham", args: { sort: "bestselling", ...price, ...stock } }];
    case "dat_truoc":
      return [{ name: "tim_san_pham", args: { category: "hang-order", ...price } }];
    case "ton_kho":
      return shown && aboutShown(text, intent) ? [{ name: "kiem_tra_ton_kho", args: { danhSach: [shown] } }] : [];
    case "tuong_tu":
      return shown && aboutShown(text, intent) ? [{ name: "san_pham_tuong_tu", args: { q: shown } }] : [];
    case "chi_tiet":
      return shown && intent.followUp ? [{ name: "chi_tiet_san_pham", args: { q: shown } }] : [];
    case "so_sanh":
      return lastShown.length >= 2 && (intent.followUp || / (hai|2) (con|mau|san pham) /.test(fold(text))) ? [{ name: "so_sanh_san_pham", args: { danhSach: lastShown.slice(0, 2).map((p) => p.sku) } }] : [];
    default:
      return [];
  }
}

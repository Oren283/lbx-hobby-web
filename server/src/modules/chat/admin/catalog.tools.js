// Công cụ tra cứu sản phẩm / kiến thức / chính sách của Trợ lý AI admin (API.md §7.16), dùng lại hàm của LBX Bot
// (../tools) nhưng KHÔNG có công cụ dữ liệu khách (yêu thích, đơn của tôi, thanh toán của tôi). Các hàm bot chỉ đọc dữ liệu
// công khai; ở đây tham số kiểm bằng zod .strict() và mọi lần gọi vẫn qua runtime admin (JWT + RBAC + DLP).
import { z } from "zod";
import { FUNCTIONS } from "../tools/index.js";
import { listPublic, publicBySkus } from "../../products/product.service.js";
import { listPublic as listCategories } from "../../categories/category.service.js";
import { getSettings } from "../settings.service.js";
import { looseScore } from "../mentions.js";
import { Store } from "../../stores/store.model.js";
import { money } from "./blocks.js";
import { branchStock } from "./insights.service.js";

const n = (v) => (v ?? 0).toLocaleString("vi-VN");

/** Ngữ cảnh tối thiểu các hàm LBX Bot cần, không có khách (customer) hay đơn của khách. */
async function botCtx() {
  const settings = await getSettings();
  let catalogCache = null;
  let catNames = null;
  const ctx = {
    customer: null,
    orderKeys: [],
    settings,
    found: new Map(),
    state: { detail: null, compare: [], usedOrders: false },
    catalog: async () => (catalogCache ??= (await listPublic({ sort: "bestselling", page: 1, limit: 100 })).items),
    categoryNames: async () => (catNames ??= new Map((await listCategories()).map((c) => [c.slug, c.name]))),
    findOne: async (key) => {
      const k = String(key ?? "").trim().slice(0, 100);
      if (!k) return null;
      const [bySku] = await publicBySkus([k.toUpperCase()]);
      if (bySku) return bySku;
      const { items } = await listPublic({ q: k, sort: "bestselling", page: 1, limit: 1 });
      if (items[0]) return items[0];
      const best = (await ctx.catalog()).map((p) => ({ p, s: looseScore(p, k) })).sort((a, b) => b.s - a.s)[0];
      return best && best.s >= 0.67 ? best.p : null;
    },
  };
  return ctx;
}

const BOT = new Map(FUNCTIONS.map((f) => [f.name, f]));

/** Công cụ admin từ một hàm LBX Bot: cùng mô tả / tham số, schema thêm .strict(). */
function fromBot(botName, { name = botName, pages, description, blocks }) {
  const fn = BOT.get(botName);
  if (!fn) throw new Error(`Không có hàm LBX Bot ${botName}`);
  return {
    name,
    description: description ?? fn.description,
    pages,
    ...(fn.parameters ? { parameters: fn.parameters } : {}),
    schema: fn.schema ? fn.schema.strict() : z.object({}).strict(),
    run: async (args) => ({ data: await fn.run(args, await botCtx()) }),
    ...(blocks ? { blocks } : {}),
  };
}

/** Bảng sản phẩm (tên, giá, tình trạng) cho các kết quả có items. */
const productTable = (title) => (d) =>
  d?.items?.length
    ? [{ type: "table", ...(title ? { title } : {}), columns: [{ label: "SKU" }, { label: "Sản phẩm" }, { label: "Giá", align: "right" }, { label: "Tình trạng" }], rows: d.items.slice(0, 15).map((p) => [{ v: p.sku ?? "" }, { v: p.name }, { v: money(p.price) }, { v: p.status ?? "" }]) }]
    : [];

/** Trang có dữ liệu sản phẩm công khai (nhân viên bán hàng tư vấn khách qua orders / promos). */
const CATALOG = ["products", "inventory", "orders", "promos"];

export const CATALOG_TOOLS = [
  /* ───── Tồn kho chi nhánh ───── */
  {
    name: "ton_kho_chi_nhanh",
    description:
      "Tồn kho THEO CHI NHÁNH (cửa hàng). Không q: tổng từng chi nhánh (số mẫu còn hàng, tổng số lượng); kèm branch thì thêm các mẫu tồn nhiều nhất và số mẫu hết hàng ở chi nhánh đó. Có q (tên / SKU): số lượng từng chi nhánh của các sản phẩm khớp. Tên chi nhánh sai thì kết quả trả danh sách chiNhanh để hỏi lại.",
    pages: ["inventory", "branchStock"],
    parameters: {
      type: "OBJECT",
      properties: {
        branch: { type: "STRING", description: "Tên chi nhánh / cửa hàng như nhân viên gọi, bỏ trống = mọi chi nhánh" },
        q: { type: "STRING", description: "Tên hoặc SKU sản phẩm" },
        limit: { type: "INTEGER", description: "1–30, mặc định 15" },
      },
    },
    schema: z.object({ branch: z.string().trim().max(100).optional(), q: z.string().trim().max(100).optional(), limit: z.coerce.number().int().min(1).max(30).default(15) }).strict(),
    run: async (args) => ({ data: await branchStock(args) }),
    blocks: (d) => {
      if (d.error) return [];
      if (d.items && d.items[0]?.byBranch) {
        const cols = d.branches.slice(0, 4);
        return [{ type: "table", title: `${n(d.total)} sản phẩm khớp`, columns: [{ label: "Sản phẩm" }, ...cols.map((c) => ({ label: c.slice(0, 40), align: "right" })), { label: "Còn bán", align: "right" }], rows: d.items.map((p) => [{ v: p.name }, ...cols.map((c) => ({ v: n(p.byBranch[c]) })), { v: n(p.available), tone: p.available <= p.minStock ? "warn" : undefined }]) }];
      }
      return [
        { type: "stats", items: d.branches.slice(0, 8).map((b) => ({ label: b.name.slice(0, 60), value: `${n(b.models)} mẫu`, note: `${n(b.units)} sản phẩm · ${b.status}`, tone: b.status === "Đang mở" ? undefined : "muted" })) },
        ...(d.items?.length ? [{ type: "table", title: `Tồn nhiều nhất · ${d.branches[0].name}`.slice(0, 80), columns: [{ label: "SKU" }, { label: "Sản phẩm" }, { label: "Số lượng", align: "right" }], rows: d.items.map((p) => [{ v: p.sku }, { v: p.name }, { v: n(p.qty) }]) }] : []),
      ];
    },
  },

  /* ───── Sản phẩm (dữ liệu công khai, như LBX Bot) ───── */
  fromBot("danh_muc", { pages: ["products", "inventory", "categories"] }),
  fromBot("tim_theo_dac_diem", { pages: CATALOG, blocks: productTable("Khớp đặc điểm") }),
  fromBot("tim_theo_nghia", { pages: CATALOG, blocks: productTable("Gần nghĩa với mô tả") }),
  fromBot("chi_tiet_san_pham", { pages: CATALOG }),
  fromBot("danh_gia_san_pham", { pages: [...CATALOG, "reviews"] }),
  fromBot("so_sanh_san_pham", {
    pages: CATALOG,
    blocks: (d) =>
      d?.items?.length >= 2
        ? [{ type: "table", title: "So sánh", columns: [{ label: "" }, ...d.items.slice(0, 4).map((p) => ({ label: p.name.slice(0, 40) }))], rows: [["Giá", (p) => money(p.price)], ["Tình trạng", (p) => p.status], ["Hãng", (p) => p.brand ?? ""]].map(([l, f]) => [{ v: l }, ...d.items.slice(0, 4).map((p) => ({ v: String(f(p) ?? "") }))]) }]
        : [],
  }),
  fromBot("goi_y_san_pham", { pages: CATALOG, blocks: productTable("Gợi ý") }),
  fromBot("san_pham_tuong_tu", { pages: CATALOG, blocks: productTable("Mẫu tương tự") }),
  fromBot("kiem_tra_ton_kho", {
    pages: CATALOG,
    description: "Tình trạng còn hàng NGAY LÚC NÀY của 1–4 sản phẩm (SKU hoặc tên) như khách thấy: số có thể bán, tên các cửa hàng đang mở có hàng. Số lượng từng chi nhánh: dùng ton_kho_chi_nhanh.",
  }),
  fromBot("gia_ban", { pages: CATALOG }),
  fromBot("tinh_tien", { pages: ["orders", "promos", "payments"], description: "Tính thử tổng tiền một giỏ hàng (tạm tính, mã giảm giá, phí ship, tiền cọc hàng đặt trước) để báo giá cho khách. Không tạo đơn." }),

  /* ───── Kiến thức, chính sách, cửa hàng ───── */
  fromBot("tra_cuu_kien_thuc", { pages: ["profile"], description: "Tra cứu tài liệu shop đã nạp cho LBX Bot (hướng dẫn lắp ráp, dụng cụ, bảo quản, câu hỏi thường gặp, tài liệu admin viết) theo câu hỏi. Không chứa giá / tồn kho." }),
  fromBot("tin_tuc", { pages: ["profile"], description: "Tin tức đã đăng trên website. Không có slug: bài mới nhất. Có slug: nội dung một bài." }),
  fromBot("chinh_sach", { pages: ["profile"] }),
  {
    name: "danh_sach_cua_hang",
    description: "Các cửa hàng / chi nhánh của shop: tên, tỉnh thành, địa chỉ, trạng thái (đang mở / đã đóng).",
    pages: ["profile"],
    schema: z.object({}).strict(),
    run: async () => ({ data: { items: (await Store.find().sort({ createdAt: 1, _id: 1 }).lean()).map(({ name, province, address, status }) => ({ name, province, address, status: status === "OPEN" ? "Đang mở" : "Đã đóng" })) } }),
    blocks: (d) => (d.items.length ? [{ type: "table", title: `${n(d.items.length)} cửa hàng`, columns: [{ label: "Cửa hàng" }, { label: "Tỉnh thành" }, { label: "Trạng thái" }], rows: d.items.map((s) => [{ v: s.name }, { v: s.province }, { v: s.status, tone: s.status === "Đang mở" ? undefined : "muted" }]) }] : []),
  },
];

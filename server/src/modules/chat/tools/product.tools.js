// Công cụ sản phẩm của LBX Bot (API.md §6.8 Tool registry): tìm kiếm (từ khóa, thuộc tính, ngữ nghĩa, kết hợp),
// chi tiết, so sánh, gợi ý, tồn kho, giá. Chỉ trả dữ liệu công khai; sản phẩm tìm được ghi vào ctx.found (thẻ).
import { z } from "zod";
import { listPublic, publicBySkus } from "../../products/product.service.js";
import { listPublic as listCategories } from "../../categories/category.service.js";
import { listForProduct } from "../../reviews/review.service.js";
import { BranchStock } from "../../branches/branchStock.model.js";
import { Store } from "../../stores/store.model.js";
import { retrieve } from "../rag.service.js";
import { looseScore, specMatch } from "../mentions.js";
import { fold, row, saleOf, stockOf, str, filters, filterParams, productList } from "./shared.js";

/** slug danh mục hợp lệ (gồm 'hang-order') cho bộ lọc, không hợp lệ → bỏ lọc. */
export async function categoryFilter(slug) {
  const s = String(slug ?? "").trim().slice(0, 80).toLowerCase();
  if (!s) return undefined;
  if (s === "hang-order") return s;
  return (await listCategories()).some((c) => c.slug === s) ? s : undefined;
}

/** Bộ lọc chung → query của listPublic. */
async function baseQuery({ q, minPrice, maxPrice, inStock, category, sort }, limit = 8) {
  return {
    q: typeof q === "string" && q ? q.slice(0, 100) : undefined,
    minPrice: Number.isFinite(minPrice) ? minPrice : undefined,
    maxPrice: Number.isFinite(maxPrice) ? maxPrice : undefined,
    inStock: inStock === true,
    category: await categoryFilter(category),
    sort: ["price_asc", "price_desc", "newest"].includes(sort) ? sort : "bestselling",
    page: 1,
    limit,
  };
}

/* ───────────── AttributeSearchTool ───────────── */

/**
 * Sản phẩm có ĐỦ mọi thuộc tính (dòng specs / features / tên danh mục). Không mẫu nào đủ: trả các mẫu gần nhất
 * (điểm trung bình ≥ 0,5) kèm dòng liên quan để model tự xét theo NGHĨA, thay vì kết luận "không có".
 */
async function attributeSearch(wanted, filterArgs, ctx) {
  const query = await baseQuery({ ...filterArgs, q: undefined }, 100);
  const { items: all } = await listPublic(query);
  // Tên danh mục cũng là một đặc điểm (vd. danh mục "Mô hình hoàn thiện" cho câu "mẫu nào lắp sẵn")
  const catName = await ctx.categoryNames();
  const scored = all.map((p) => {
    const extra = catName.has(p.category) ? [`Danh mục: ${catName.get(p.category)}`] : [];
    const each = wanted.map((w) => specMatch(p, w, extra));
    const score = each.reduce((s, m) => s + m.score, 0) / each.length;
    return { p, score, all: each.every((m) => m.score === 1), lines: [...new Set(each.flatMap((m) => m.lines))].slice(0, 3) };
  });
  const exact = scored.filter((x) => x.all);
  const near = exact.length ? [] : scored.filter((x) => x.score >= 0.5).sort((a, b) => b.score - a.score).slice(0, 12);
  const pick = exact.length ? exact.slice(0, 8) : near;
  for (const { p } of pick) ctx.found.set(p.sku, p);
  return {
    ...(exact.length ? {} : near.length ? { chiKhopGanDung: true } : { khongMauNaoCoDacDiem: true }),
    total: exact.length || near.length,
    items: pick.map(({ p, lines }) => ({ ...row(p), dongKhop: lines })),
  };
}

/* ───────────── SemanticSearchTool ───────────── */

/** SKU gần nghĩa nhất với `text` theo vector sản phẩm (RAG), bỏ `exclude`. */
async function semanticSkus(text, ctx, exclude = new Set(), k = 8) {
  const hits = await retrieve(text, k, ctx.settings.minScore);
  return [...new Set(hits.map((h) => h.sku).filter((s) => s && !exclude.has(s)))];
}

/** Sản phẩm theo danh sách SKU, giữ thứ tự, qua đủ bộ lọc. */
async function productsBySkus(skus, query) {
  if (!skus.length) return [];
  const { items } = await listPublic({ ...query, q: undefined, skus: skus.join(","), limit: skus.length });
  return skus.map((s) => items.find((p) => p.sku === s)).filter(Boolean);
}

/* ───────────── ProductSearchTool + HybridSearchTool ───────────── */

/** Từ khóa (chuỗi con), rồi tìm lỏng từng từ; báo đúng mẫu nhưng hết hàng. */
async function keywordSearch(query) {
  let { items, total } = await listPublic(query);
  // Đúng mẫu khách hỏi nhưng đã hết hàng: trả mẫu đó kèm "Hết hàng" thay vì lặng lẽ bỏ đi rồi gợi ý mẫu khác
  let soldOut = false;
  if (!total && query.q && query.inStock) {
    ({ items, total } = await listPublic({ ...query, inStock: false }));
    soldOut = total > 0;
  }
  // Không khớp nguyên cụm: tìm lỏng từng từ (đảo thứ tự, sai chính tả nhẹ, "mb" = metal build)
  let near = false;
  if (!total && query.q) {
    const { items: all } = await listPublic({ ...query, q: undefined, inStock: false, limit: 100 });
    const scored = all.map((p) => ({ p, s: looseScore(p, query.q) }));
    let hit = scored.filter((x) => x.s === 1).map((x) => x.p);
    if (!hit.length) {
      hit = scored.filter((x) => x.s >= 0.5).sort((a, b) => b.s - a.s).map((x) => x.p);
      near = hit.length > 0;
    }
    const avail = query.inStock ? hit.filter((p) => p.available > 0) : hit;
    if (hit.length && !avail.length) soldOut = true;
    items = (avail.length ? avail : hit).slice(0, 8);
    total = items.length;
  }
  return { items, total, soldOut, near };
}

const SEARCH_ARGS = z.object({ q: str(100).optional(), sort: str(20).optional(), dacDiem: str(100).optional(), ...filters });

/* ───────────── Gợi ý (RecommendationTool) ───────────── */

/** Mẫu dễ lắp cho người mới (HG, EG, SD, không cần keo…) lên trước; PG, MGEX, Metal Build xuống sau. */
function beginnerScore(p) {
  const t = ` ${fold([p.name, ...(p.specs ?? []).map((s) => `${s.label} ${s.value}`), ...(p.features ?? [])].join(" ")).replace(/[^a-z0-9/]+/g, " ")} `;
  let s = 0;
  if (/ (hg|high grade|eg|entry grade|sd|sdcs|bb senshi|de lap|khong can keo|snap fit|nguoi moi) /.test(t)) s += 2;
  if (/ (pg|perfect grade|mgex|metal build|1\/60) /.test(t)) s -= 2;
  return s;
}

export const productFunctions = [
  {
    tool: "ProductSearchTool",
    name: "danh_muc",
    description: "Danh mục sản phẩm của shop (slug dùng cho tim_san_pham).",
    run: async () => (await listCategories()).map(({ id, slug, name, parent }) => ({ id, slug, name, ...(parent ? { parent } : {}) })),
  },
  {
    tool: "HybridSearchTool",
    name: "tim_san_pham",
    description: "Tìm sản phẩm đang bán theo từ khóa (tên, hãng hoặc SKU), khoảng giá (VND) và đặc điểm (xuất xứ, chất liệu, chiều cao, phân loại…). Kết hợp tìm từ khóa, tìm gần đúng và tìm theo nghĩa. Mỗi mẫu kèm các dòng đặc điểm (specs).",
    parameters: {
      type: "OBJECT",
      properties: {
        q: { type: "STRING", description: "Từ khóa ngắn, ví dụ: gundam, bandai, metal build" },
        ...filterParams,
        sort: { type: "STRING", description: "bestselling (mặc định), price_asc, price_desc, newest" },
        dacDiem: { type: "STRING", description: 'Lọc theo dòng đặc điểm, vd. "xuất xứ Nhật Bản", "chất liệu ABS", "phân loại Model Kit"' },
      },
    },
    schema: SEARCH_ARGS,
    run: async (args, ctx) => {
      const spec = args.dacDiem?.trim() ?? "";
      // Lọc theo đặc điểm admin nhập (không suy từ tên hãng): giao cho AttributeSearchTool
      if (spec) return attributeSearch([spec], args, ctx);
      const query = await baseQuery(args);
      let { items, total, soldOut, near } = await keywordSearch(query);
      // HYBRID SEARCH: từ khóa ra ít (< 3) → bổ sung mẫu gần NGHĨA từ vector sản phẩm (RAG), vẫn qua đủ bộ lọc
      // giá / danh mục / còn hàng; đánh dấu theoNghia để model biết đó là gợi ý liên quan, không phải khớp tên.
      const semantic = new Set();
      if (query.q && total < 3) {
        const more = await productsBySkus(await semanticSkus(query.q, ctx, new Set(items.map((p) => p.sku))), query);
        for (const p of more) semantic.add(p.sku);
        items = [...items, ...more].slice(0, 8);
        total = items.length;
      }
      // Từ khóa không khớp (vd. khách gọi mọi mô hình là "Gundam") → gợi ý mẫu khác cùng tầm giá
      const fallback = !total && Boolean(query.q);
      if (fallback) ({ items, total } = await listPublic({ ...query, q: undefined }));
      for (const p of items) ctx.found.set(p.sku, p);
      return {
        ...(fallback ? { khongKhopTuKhoa: true } : {}),
        ...(soldOut ? { dungMauNhungHetHang: true } : {}),
        ...(near ? { ganDung: true } : {}),
        total,
        items: items.map((p) => ({ ...row(p), ...(semantic.has(p.sku) ? { theoNghia: true } : {}) })),
      };
    },
  },
  {
    tool: "AttributeSearchTool",
    name: "tim_theo_dac_diem",
    description: 'Tìm sản phẩm có ĐỦ mọi thuộc tính khách nêu (dòng đặc điểm, ý thông tin, tên danh mục), vd. ["khung xương hợp kim", "tỷ lệ 1/100"], "lắp sẵn" (hiểu theo nghĩa = hoàn thiện sẵn); kèm bộ lọc giá, danh mục, còn hàng.',
    parameters: {
      type: "OBJECT",
      properties: { danhSachDacDiem: { type: "ARRAY", items: { type: "STRING" }, description: "1–5 thuộc tính, mỗi thuộc tính một cụm ngắn" }, ...filterParams },
      required: ["danhSachDacDiem"],
    },
    schema: z.object({ danhSachDacDiem: z.array(str(100).min(1)).min(1).max(5), ...filters }),
    run: async ({ danhSachDacDiem, ...rest }, ctx) => attributeSearch(danhSachDacDiem, rest, ctx),
  },
  {
    tool: "SemanticSearchTool",
    name: "tim_theo_nghia",
    description: 'Tìm sản phẩm gần NGHĨA với một mô tả tự do (vd. "robot màu trắng cánh xanh", "mô hình rồng để trưng bày") bằng tìm kiếm vector; dùng khi khách mô tả mà không nêu tên.',
    parameters: { type: "OBJECT", properties: { moTa: { type: "STRING", description: "Mô tả của khách" }, ...filterParams }, required: ["moTa"] },
    schema: z.object({ moTa: str(200).min(1), ...filters }),
    run: async ({ moTa, ...rest }, ctx) => {
      const query = await baseQuery(rest);
      const items = (await productsBySkus(await semanticSkus(moTa, ctx, new Set(), 12), query)).slice(0, 8);
      for (const p of items) ctx.found.set(p.sku, p);
      return { total: items.length, items: items.map((p) => ({ ...row(p), theoNghia: true })) };
    },
  },
  {
    tool: "ProductDetailTool",
    name: "chi_tiet_san_pham",
    description: "Mô tả đầy đủ của sản phẩm đang bán, tìm theo SKU hoặc một phần tên.",
    parameters: { type: "OBJECT", properties: { q: { type: "STRING", description: "SKU hoặc một phần tên" } }, required: ["q"] },
    schema: z.object({ q: str(100).min(1) }),
    run: async ({ q }, ctx) => {
      const { items } = await listPublic({ q, sort: "bestselling", page: 1, limit: 3 });
      for (const p of items) ctx.found.set(p.sku, p);
      if (items[0]) ctx.state.detail = items[0]; // storefront hiện khung đặc điểm của sản phẩm này (API.md §6.8)
      return {
        items: items.map((p) => ({
          sku: p.sku, name: p.name, brand: p.brand, price: p.price, status: stockOf(p), isPreorder: p.isPreorder, deposit: p.deposit, releaseDate: p.releaseDate, ...saleOf(p),
          description: p.description?.slice(0, 4000) || "", features: p.features ?? [], specs: p.specs ?? [],
        })),
      };
    },
  },
  {
    tool: "ProductDetailTool",
    name: "danh_gia_san_pham",
    description: "Đánh giá của khách về một sản phẩm: điểm trung bình, số lượt, nội dung mới nhất.",
    parameters: { type: "OBJECT", properties: { sku: { type: "STRING" } }, required: ["sku"] },
    schema: z.object({ sku: str(40).min(1) }),
    run: async ({ sku }) => {
      const [p] = await publicBySkus([sku.toUpperCase()]);
      if (!p) return { error: "Không có sản phẩm này." };
      const { items, summary } = await listForProduct(p.slug, { page: 1, limit: 5 });
      return { diemTrungBinh: summary.avg, soLuot: summary.count, moiNhat: items.map((r) => ({ sao: r.star, noiDung: String(r.text ?? "").slice(0, 500), ...(r.reply ? { shopTraLoi: String(r.reply).slice(0, 500) } : {}) })) };
    },
  },
  {
    tool: "ProductCompareTool",
    name: "so_sanh_san_pham",
    description: "So sánh 2–4 sản phẩm đang bán: giá, tình trạng, hãng, toàn bộ đặc điểm. Bảng so sánh tự hiện cho khách.",
    parameters: { type: "OBJECT", properties: { danhSach: { type: "ARRAY", items: { type: "STRING" }, description: "2–4 SKU hoặc tên sản phẩm" } }, required: ["danhSach"] },
    schema: z.object({ danhSach: productList }),
    run: async ({ danhSach }, ctx) => {
      const got = [];
      const missing = [];
      for (const k of danhSach) {
        const p = await ctx.findOne(k);
        if (!p) missing.push(k);
        else if (!got.some((x) => x.sku === p.sku)) got.push(p);
      }
      if (got.length >= 2) ctx.state.compare = got;
      for (const p of got) ctx.found.set(p.sku, p);
      return {
        ...(missing.length ? { khongThay: missing } : {}),
        ...(got.length < 2 ? { canThem: "Cần ít nhất 2 sản phẩm tìm được để so sánh." } : {}),
        items: got.map((p) => ({
          sku: p.sku, name: p.name, brand: p.brand, category: p.category, price: p.price, oldPrice: p.oldPrice, status: stockOf(p),
          isPreorder: p.isPreorder, deposit: p.deposit, releaseDate: p.releaseDate, ...saleOf(p),
          specs: (p.specs ?? []).map((s) => `${s.label}: ${s.value}`), features: (p.features ?? []).slice(0, 6),
        })),
      };
    },
  },
  {
    tool: "RecommendationTool",
    name: "goi_y_san_pham",
    description: "Gợi ý mẫu CÒN HÀNG theo ngân sách / danh mục, ưu tiên bán chạy; nguoiMoi = true đưa mẫu dễ lắp (HG, EG, SD, không cần keo) lên trước.",
    parameters: { type: "OBJECT", properties: { minPrice: filterParams.minPrice, maxPrice: filterParams.maxPrice, category: filterParams.category, nguoiMoi: { type: "BOOLEAN", description: "Khách mới chơi" } } },
    schema: z.object({ minPrice: filters.minPrice, maxPrice: filters.maxPrice, category: filters.category, nguoiMoi: z.boolean().optional() }),
    run: async ({ nguoiMoi, ...rest }, ctx) => {
      const query = await baseQuery({ ...rest, inStock: true }, 40);
      const { items } = await listPublic(query);
      const ranked = nguoiMoi ? items.map((p, i) => ({ p, s: beginnerScore(p), i })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.p) : items;
      const pick = ranked.slice(0, 5);
      for (const p of pick) ctx.found.set(p.sku, p);
      return { ...(pick.length ? {} : { khongCoMauConHang: true }), total: pick.length, items: pick.map(row) };
    },
  },
  {
    tool: "RecommendationTool",
    name: "san_pham_tuong_tu",
    description: "Sản phẩm tương tự / thay thế cho một mẫu (cùng danh mục, hãng, tầm giá, dòng, tỉ lệ), ưu tiên còn hàng.",
    parameters: { type: "OBJECT", properties: { q: { type: "STRING", description: "SKU hoặc tên mẫu gốc" } }, required: ["q"] },
    schema: z.object({ q: str(100).min(1) }),
    run: async ({ q }, ctx) => {
      const base = await ctx.findOne(q);
      if (!base) return { khongThayMauGoc: true };
      const key = (p, label) => fold((p.specs ?? []).find((s) => fold(s.label) === label)?.value ?? "");
      const LABELS = ["dong san pham", "series", "ty le", "phan loai"];
      const ranked = (await ctx.catalog())
        .filter((p) => p.sku !== base.sku)
        .map((p) => {
          let s = 0;
          if (base.category && p.category === base.category) s += 3;
          if (p.brand && p.brand === base.brand) s += 2;
          if (base.price > 0 && p.price >= base.price * 0.5 && p.price <= base.price * 1.5) s += 2;
          for (const l of LABELS) if (key(base, l) && key(p, l) === key(base, l)) s += 1;
          if (p.available > 0) s += 1;
          return { p, s };
        })
        .filter((x) => x.s >= 3)
        .sort((a, b) => b.s - a.s)
        .slice(0, 5)
        .map((x) => x.p);
      for (const p of ranked) ctx.found.set(p.sku, p);
      return {
        goc: { sku: base.sku, name: base.name, price: base.price, status: stockOf(base) },
        total: ranked.length,
        items: ranked.map((p) => ({ sku: p.sku, name: p.name, brand: p.brand, price: p.price, status: stockOf(p), ...saleOf(p) })),
      };
    },
  },
  {
    tool: "InventoryTool",
    name: "kiem_tra_ton_kho",
    description: "Kiểm tra tồn kho NGAY LÚC NÀY của 1–4 sản phẩm (SKU hoặc tên): tình trạng, số có thể bán, các cửa hàng đang có hàng.",
    parameters: { type: "OBJECT", properties: { danhSach: { type: "ARRAY", items: { type: "STRING" }, description: "1–4 SKU hoặc tên" } }, required: ["danhSach"] },
    schema: z.object({ danhSach: productList }),
    run: async ({ danhSach }, ctx) => {
      const got = [];
      const missing = [];
      for (const k of danhSach) {
        const p = await ctx.findOne(k);
        if (!p) missing.push(k);
        else if (!got.some((x) => x.sku === p.sku)) got.push(p);
      }
      // Chi nhánh đang mở có hàng (§8.21): chỉ tên, không nêu số lượng từng kho
      const rows = got.length ? await BranchStock.find({ sku: { $in: got.map((p) => p.sku) }, qty: { $gt: 0 } }).lean() : [];
      const stores = rows.length ? new Map((await Store.find({ _id: { $in: rows.map((r) => r.storeId) }, status: "OPEN" }).select("name").lean()).map((s) => [String(s._id), s.name])) : new Map();
      for (const p of got) ctx.found.set(p.sku, p);
      return {
        ...(missing.length ? { khongThay: missing } : {}),
        items: got.map((p) => ({
          sku: p.sku, name: p.name, status: stockOf(p), available: p.available, isPreorder: p.isPreorder, releaseDate: p.releaseDate,
          conTaiCuaHang: rows.filter((r) => r.sku === p.sku && stores.has(String(r.storeId))).map((r) => stores.get(String(r.storeId))),
        })),
      };
    },
  },
  {
    tool: "PricingTool",
    name: "gia_ban",
    description: "Giá bán hiện tại của 1–4 sản phẩm (SKU hoặc tên): giá đang bán, giá gốc, flash sale và giờ kết thúc, tiền cọc hàng đặt trước.",
    parameters: { type: "OBJECT", properties: { danhSach: { type: "ARRAY", items: { type: "STRING" }, description: "1–4 SKU hoặc tên" } }, required: ["danhSach"] },
    schema: z.object({ danhSach: productList }),
    run: async ({ danhSach }, ctx) => {
      const got = [];
      const missing = [];
      for (const k of danhSach) {
        const p = await ctx.findOne(k);
        if (!p) missing.push(k);
        else if (!got.some((x) => x.sku === p.sku)) got.push(p);
      }
      for (const p of got) ctx.found.set(p.sku, p);
      return {
        ...(missing.length ? { khongThay: missing } : {}),
        items: got.map((p) => {
          const regular = p.flash?.price ?? p.oldPrice;
          return {
            sku: p.sku, name: p.name, price: p.price, ...(p.oldPrice ? { oldPrice: p.oldPrice } : {}), ...saleOf(p),
            ...(regular && regular > p.price ? { tietKiem: regular - p.price } : {}),
            ...(p.isPreorder ? { isPreorder: true, deposit: p.deposit, releaseDate: p.releaseDate } : {}),
          };
        }),
      };
    },
  },
];


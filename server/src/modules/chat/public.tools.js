// Công cụ chỉ đọc của LBX Bot cho những gì khách vốn xem được trên web (API.md §6.8):
// danh mục, mã giảm giá công khai, tin tức, đánh giá, tính tiền thử, sản phẩm yêu thích của chính khách.
import { publicBySkus } from "../products/product.service.js";
import { listPublic as listCategories } from "../categories/category.service.js";
import { listPublic as listPromos } from "../promos/promo.service.js";
import { listPublic as listPosts, getPublic as getPost } from "../posts/post.service.js";
import { listForProduct } from "../reviews/review.service.js";
import { priceCart } from "../orders/pricing.service.js";
import { ApiError } from "../../utils/ApiError.js";

const str = (v, max = 100) => String(v ?? "").trim().slice(0, max);

/** Sản phẩm đang bán theo đúng SKU, hoặc null. */
const bySku = async (sku) => (await publicBySkus([str(sku, 40).toUpperCase()]))[0] ?? null;

export const publicTools = ({ customer, onProduct }) => [
  {
    name: "danh_muc",
    description: "Danh mục sản phẩm của shop (slug dùng cho tim_san_pham).",
    run: async () => (await listCategories()).map(({ id, slug, name, parent }) => ({ id, slug, name, ...(parent ? { parent } : {}) })),
  },
  {
    name: "ma_giam_gia",
    description: "Các mã giảm giá khách đang dùng được: loại, mức giảm, đơn tối thiểu, hạn dùng.",
    run: async () => ({ items: await listPromos() }),
  },
  {
    name: "tin_tuc",
    description: "Tin tức của shop. Không có slug: danh sách bài mới nhất. Có slug: nội dung một bài.",
    parameters: { type: "OBJECT", properties: { slug: { type: "STRING" } } },
    run: async ({ slug }) => {
      if (!slug) return { items: (await listPosts({ page: 1, limit: 5 })).items.map((p) => ({ slug: p.slug, title: p.title, excerpt: p.excerpt })) };
      const p = await getPost(str(slug, 200));
      return { title: p.title, body: (p.body ?? []).join("\n").slice(0, 4000) };
    },
  },
  {
    name: "danh_gia_san_pham",
    description: "Đánh giá của khách về một sản phẩm: điểm trung bình, số lượt, nội dung mới nhất.",
    parameters: { type: "OBJECT", properties: { sku: { type: "STRING" } }, required: ["sku"] },
    run: async ({ sku }) => {
      const p = await bySku(sku);
      if (!p) return { error: "Không có sản phẩm này." };
      const { items, summary } = await listForProduct(p.slug, { page: 1, limit: 5 });
      return { diemTrungBinh: summary.avg, soLuot: summary.count, moiNhat: items.map((r) => ({ sao: r.star, noiDung: str(r.text, 500), ...(r.reply ? { shopTraLoi: str(r.reply, 500) } : {}) })) };
    },
  },
  {
    name: "tinh_tien",
    description: "Tính thử tổng tiền một giỏ hàng (tạm tính, giảm giá, phí ship, tiền cọc nếu có hàng đặt trước). Không đặt hàng.",
    parameters: {
      type: "OBJECT",
      properties: {
        items: { type: "ARRAY", items: { type: "OBJECT", properties: { sku: { type: "STRING" }, qty: { type: "INTEGER" } }, required: ["sku", "qty"] } },
        method: { type: "STRING", description: "SHIP (giao tận nơi) hoặc PICKUP (nhận tại cửa hàng)" },
        province: { type: "STRING", description: "Tỉnh thành nhận hàng" },
        promoCode: { type: "STRING" },
      },
      required: ["items"],
    },
    run: async ({ items, method, province, promoCode }) => {
      const lines = (Array.isArray(items) ? items : []).slice(0, 10)
        .map((x) => ({ sku: str(x?.sku, 40).toUpperCase(), qty: Math.min(999, Math.max(1, Math.trunc(x?.qty) || 1)) }))
        .filter((x) => x.sku);
      if (!lines.length) return { error: "Chưa có sản phẩm để tính." };
      try {
        const q = await priceCart({ items: lines, method: method === "PICKUP" ? "PICKUP" : "SHIP", province: str(province), promoCode: str(promoCode, 40).toUpperCase() || null });
        return { sanPham: q.items.map(({ name, price, qty, lineTotal }) => ({ name, price, qty, lineTotal })), tamTinh: q.subtotal, giamGia: q.discount, phiShip: q.fee, tong: q.total, ...(q.depositDue ? { tienCoc: q.depositDue } : {}) };
      } catch (err) {
        if (err instanceof ApiError) return { error: err.message }; // mã hết hạn, hết hàng…
        throw err;
      }
    },
  },
  {
    name: "san_pham_yeu_thich",
    description: "Danh sách yêu thích của chính khách đang đăng nhập.",
    run: async () => {
      if (!customer) return { daDangNhap: false };
      const items = await publicBySkus([...customer.wishlist].reverse().slice(0, 10));
      items.forEach(onProduct);
      return { daDangNhap: true, items: items.map((p) => ({ sku: p.sku, name: p.name, price: p.price, available: p.available })) };
    },
  },
];

/** slug danh mục hợp lệ (gồm 'hang-order') cho bộ lọc của tim_san_pham, không hợp lệ → bỏ lọc. */
export async function categoryFilter(slug) {
  const s = str(slug, 80).toLowerCase();
  if (!s) return undefined;
  if (s === "hang-order") return s;
  return (await listCategories()).some((c) => c.slug === s) ? s : undefined;
}


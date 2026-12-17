// Phần dùng chung của các công cụ LBX Bot (API.md §6.8): định dạng dữ liệu cho model, schema zod.
import { z } from "zod";

export const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().trim();

export const vnTime = (d) => new Date(d).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false });

/** Tình trạng cho model, cùng cách tính với khung đặc điểm trên website. */
export const stockOf = (p) => (p.isPreorder ? (p.available > 0 ? "Hàng đặt trước, đặt được" : "Hàng đặt trước, chưa đặt được") : p.available > 0 ? "Còn hàng" : "Hết hàng");

/** Field flash sale của một ProductPublic cho model (price đã là giá sale). Không sale → {}. */
export const saleOf = (p) => (p.flash ? { flashSale: true, regularPrice: p.flash.price, flashEndsAt: vnTime(p.flash.endsAt) } : {});

/** Một dòng sản phẩm trong kết quả tìm kiếm (kèm specs dạng "nhãn: giá trị"). */
export const row = (p) => ({
  sku: p.sku, sold: p.sold, name: p.name, brand: p.brand, price: p.price, oldPrice: p.oldPrice, available: p.available, status: stockOf(p),
  isPreorder: p.isPreorder, deposit: p.deposit, releaseDate: p.releaseDate, specs: (p.specs ?? []).slice(0, 30).map((s) => `${s.label}: ${s.value}`), ...saleOf(p),
});

export const str = (max) => z.string().trim().max(max);
export const num = z.coerce.number().int().min(0).max(10_000_000_000);
/** Bộ lọc chung của các công cụ tìm sản phẩm. */
export const filters = {
  minPrice: num.optional(),
  maxPrice: num.optional(),
  inStock: z.boolean().optional(),
  category: str(80).optional(),
};
export const filterParams = {
  minPrice: { type: "INTEGER", description: "Giá thấp nhất (VND)" },
  maxPrice: { type: "INTEGER", description: "Giá cao nhất (VND)" },
  inStock: { type: "BOOLEAN", description: "Chỉ lấy hàng còn" },
  category: { type: "STRING", description: "slug danh mục (xem danh_muc), hoặc hang-order cho hàng đặt trước" },
};
/** Danh sách 1–4 SKU hoặc tên sản phẩm. */
export const productList = z.array(str(100).min(1)).min(1).max(4);

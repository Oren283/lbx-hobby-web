/**
 * Truy vấn catalog cho Server Components: gọi backend (API.md §6.2, §6.4) với ISR 60 giây.
 * KHÔNG import file này trong Client Component (dùng lib/remote.ts ở trình duyệt).
 *
 * Lỗi mạng (server tắt, lúc build): danh sách trả [] để trang vẫn render, ISR sẽ nạp lại sau tối đa 60 giây.
 * Sản phẩm không tồn tại / không còn bán: trả null để trang gọi notFound().
 */
import { API_URL } from "./api";
import type { Category, Post, Product, ProductDetail, Store } from "./data";
import { toCategory, toPost, toProduct, toProductDetail, toStore, type ApiCategory, type ApiPost, type ApiProduct, type ApiStore } from "./mappers";

const REVALIDATE = 60;

class NotFound extends Error {}

/**
 * Cache tag theo loại dữ liệu. Khi admin thay đổi dữ liệu, server gọi POST /api/revalidate { tags } để xóa đúng phần cache đó
 * ngay (app/api/revalidate/route.ts); 60 giây ISR chỉ còn là dự phòng nếu server không gọi được.
 * Sản phẩm phụ thuộc cả danh mục (ẩn danh mục → ẩn sản phẩm, đường dẫn breadcrumb) nên mang cả hai tag.
 */
export const CACHE_TAGS = ["products", "categories", "stores", "posts"] as const;
export type CacheTag = (typeof CACHE_TAGS)[number];
function tagsFor(path: string): CacheTag[] {
  if (path.startsWith("/products")) return ["products", "categories"];
  if (path.startsWith("/categories")) return ["categories"];
  if (path.startsWith("/stores")) return ["stores"];
  if (path.startsWith("/posts")) return ["posts"];
  return [];
}

async function apiGet<T>(path: string, query: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
  const url = new URL(API_URL + path);
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  const res = await fetch(url, { next: { revalidate: REVALIDATE, tags: tagsFor(path) } });
  if (res.status === 404) throw new NotFound();
  if (!res.ok) throw new Error(`GET ${path} → ${res.status}`);
  return (await res.json()).data as T;
}

/** Danh sách: lỗi thì log và trả fallback để trang không sập. */
async function safe<T>(fn: () => Promise<T>, fallback: T, what: string): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (!(e instanceof NotFound)) console.error(`[catalog] Không tải được ${what}:`, (e as Error).message);
    return fallback;
  }
}

/* ───────────── Danh mục ───────────── */

export const getCategories = (): Promise<Category[]> =>
  safe(async () => (await apiGet<ApiCategory[]>("/categories")).map(toCategory), [], "danh mục");

const SPECIAL: Record<string, string> = { "tat-ca": "Tất cả sản phẩm", "hang-moi-ve": "Hàng mới về", "hang-order": "Hàng Order" };

export function categoryName(slug: string, cats: Category[]) {
  return SPECIAL[slug] ?? cats.find((c) => c.slug === slug)?.name ?? slug;
}

/* ───────────── Sản phẩm ───────────── */

/**
 * Sản phẩm đang bán trong danh mục (gồm danh mục con), hoặc tat-ca / hang-moi-ve / hang-order.
 * CategoryView lọc và sắp xếp tiếp ở trình duyệt nên lấy tối đa 100 sản phẩm.
 * preorder: chỉ hàng đặt trước của danh mục slug (trang Hàng Order chọn thêm danh mục).
 * minPrice / maxPrice: khoảng giá VND (block sản phẩm cao cấp trang chủ).
 */
type ProductFilter = { preorder?: boolean; minPrice?: number; maxPrice?: number };
export const productsIn = (slug: string, q?: string, limit = 100, { preorder, minPrice, maxPrice }: ProductFilter = {}): Promise<Product[]> =>
  safe(
    async () => (await apiGet<ApiProduct[]>("/products", { category: slug, q, limit, ...(preorder ? { preorder: true } : {}), ...(minPrice ? { minPrice } : {}), ...(maxPrice ? { maxPrice } : {}) })).map(toProduct),
    [],
    `sản phẩm (${slug})`,
  );

export const featuredProducts = (limit = 6): Promise<Product[]> =>
  safe(async () => (await apiGet<ApiProduct[]>("/products", { featured: true, limit })).map(toProduct), [], "sản phẩm nổi bật");

/** null khi không có / không còn bán. Lỗi mạng ném ra để Next hiện trang lỗi thay vì báo nhầm "không tìm thấy". */
export async function getProduct(slug: string): Promise<ProductDetail | null> {
  try {
    return toProductDetail(await apiGet<ApiProduct>(`/products/${encodeURIComponent(slug)}`));
  } catch (e) {
    if (e instanceof NotFound) return null;
    throw e;
  }
}

export const related = (slug: string, limit = 4): Promise<Product[]> =>
  safe(async () => (await apiGet<ApiProduct[]>(`/products/${encodeURIComponent(slug)}/related`, { limit })).map(toProduct), [], "sản phẩm liên quan");

export const samePriceRange = (slug: string, limit = 4): Promise<Product[]> =>
  safe(async () => (await apiGet<ApiProduct[]>(`/products/${encodeURIComponent(slug)}/similar-price`, { limit })).map(toProduct), [], "sản phẩm cùng phân khúc");

/** Slug để prerender trang sản phẩm lúc build (trang khác render lần đầu khi có người mở). */
export const productSlugs = (): Promise<string[]> =>
  safe(async () => (await apiGet<ApiProduct[]>("/products", { limit: 100 })).map((p) => p.slug), [], "slug sản phẩm");

/* ───────────── Cửa hàng ───────────── */

export const getStores = (): Promise<Store[]> => safe(async () => (await apiGet<ApiStore[]>("/stores")).map(toStore), [], "cửa hàng");

/* ───────────── Tin tức (§6.4) ───────────── */

/** Bài đã đăng (+ bài lên lịch đã tới giờ), mới nhất trước, KHÔNG có nội dung. */
export const getPosts = (limit = 20): Promise<Post[]> =>
  safe(async () => (await apiGet<ApiPost[]>("/posts", { limit })).map(toPost), [], "tin tức");

/** null khi không có / chưa đăng. */
export async function getPost(slug: string): Promise<Post | null> {
  try {
    return toPost(await apiGet<ApiPost>(`/posts/${encodeURIComponent(slug)}`));
  } catch (e) {
    if (e instanceof NotFound) return null;
    throw e;
  }
}

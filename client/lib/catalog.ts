/** Truy vấn catalog phía server (hiện đọc dữ liệu mẫu; sau thay bằng fetch `GET /api/products`). */
import { CATEGORIES, PRODUCTS, POSTS, categoryTree, type Product } from "@/lib/data";

export const visibleProducts = () => PRODUCTS.filter((p) => p.status === "Đang bán");

export const getProduct = (slug: string) => PRODUCTS.find((p) => p.slug === slug && p.status === "Đang bán");

export const getCategory = (slug: string) => CATEGORIES.find((c) => c.slug === slug);

export function categoryName(slug: string) {
  if (slug === "tat-ca") return "Tất cả sản phẩm";
  if (slug === "hang-moi-ve") return "Hàng mới về";
  if (slug === "hang-order") return "Hàng Order";
  return getCategory(slug)?.name ?? slug;
}

export function productsIn(slug: string, q?: string): Product[] {
  let list = visibleProducts();
  if (slug === "hang-moi-ve") list = list.filter((p) => p.isNew);
  else if (slug === "hang-order") list = list.filter((p) => p.name.toUpperCase().includes("HÀNG ORDER"));
  else if (slug !== "tat-ca") {
    const tree = categoryTree(slug);
    list = list.filter((p) => tree.includes(p.category));
  }
  if (q) {
    const k = q.toLowerCase();
    list = list.filter((p) => (p.name + " " + p.brand + " " + p.sku).toLowerCase().includes(k));
  }
  return list;
}

export function related(p: Product, n = 4) {
  const tree = categoryTree(CATEGORIES.find((c) => c.id === CATEGORIES.find((x) => x.slug === p.category)?.parent)?.slug ?? p.category);
  return visibleProducts().filter((x) => x.sku !== p.sku && tree.includes(x.category)).slice(0, n);
}

export function samePriceRange(p: Product, n = 4) {
  return visibleProducts()
    .filter((x) => x.sku !== p.sku && Math.abs(x.price - p.price) <= p.price * 0.6)
    .slice(0, n);
}

export const publishedPosts = () => POSTS.filter((p) => p.status === "Đã đăng");

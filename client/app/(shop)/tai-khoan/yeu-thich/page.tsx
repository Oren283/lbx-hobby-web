"use client";
import { PRODUCTS } from "@/lib/data";
import { useShop } from "@/lib/store";
import { ProductCard } from "@/components/ProductCard";

export default function Wishlist() {
  const { wishlist, toggleWish } = useShop();
  const items = PRODUCTS.filter((p) => wishlist.includes(p.sku));
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-medium text-accent">Sản phẩm yêu thích</h1>
      {items.length === 0 && <p className="py-10 text-center text-sm text-gray-500">Bạn chưa lưu sản phẩm nào.</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {items.map((p) => (
          <div key={p.sku} className="relative flex">
            <ProductCard p={p} className="flex-1" />
            <button onClick={() => toggleWish(p.sku)} className="absolute left-2.5 top-2.5 rounded-tile bg-white px-2 py-1 text-xs text-brand shadow-hairline">Bỏ thích</button>
          </div>
        ))}
      </div>
    </div>
  );
}

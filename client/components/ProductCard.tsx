"use client";
import Link from "next/link";
import { useState } from "react";
import { Eye, ShoppingCart } from "lucide-react";
import type { Product } from "@/lib/data";
import { discountPct, vnd, cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { ProductCardImage } from "./ProductCardImage";
import { QuickView } from "./QuickView";

/**
 * Product Card (figma node 2:57): 6px radius, card shadow, ảnh vuông, padding 16/20/20, gap 14.
 * Rê chuột (màn rộng): thẻ mở thêm phần "Thêm vào giỏ" bên dưới và hiện nút mắt để xem nhanh. Màn cảm ứng: nút mắt luôn hiện.
 * compact: tên 2 dòng (thẻ hẹp trong SpotlightBlock).
 */
export function ProductCard({ p, className, compact }: { p: Product; className?: string; compact?: boolean }) {
  const { addToCart, stockOf } = useShop();
  const [quick, setQuick] = useState(false);
  const off = discountPct(p.price, p.oldPrice);
  const stock = stockOf(p.sku, p.available);
  const out = stock === 0;
  return (
    <div className={cx("group relative flex min-w-0 transition-transform hover:z-20 hover:-translate-y-0.5", className)}>
      <div className={cx("relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-card bg-white shadow-card md:group-hover:rounded-b-none", out && "opacity-60")}>
        <Link href={`/san-pham/${p.slug}`} className="flex flex-1 flex-col">
          <ProductCardImage images={p.images} alt={p.name} />
          {p.isPreorder && !out && <span className="absolute left-2.5 top-2.5 rounded-tile bg-accent px-2.5 py-1 text-xs font-medium text-white">Đặt trước</span>}
          {out && <span className="absolute left-2.5 top-2.5 rounded-tile bg-ink-900 px-2.5 py-1 text-xs font-medium text-white">Hết hàng</span>}
          <div className="flex flex-1 flex-col gap-3.5 px-3 pb-4 pt-3 sm:px-5 sm:pb-5 sm:pt-4">
            <span className={cx(compact ? "line-clamp-2" : "line-clamp-3", "text-[13px] font-medium leading-[21px] text-ink-800 group-hover:text-brand sm:text-sm")}>{p.name}</span>
            <div className="mt-auto flex items-center justify-between gap-2">
              <div className="flex flex-col gap-1">
                <span className="whitespace-nowrap text-base font-medium leading-none text-brand sm:text-lg">{vnd(p.price)}</span>
                {p.oldPrice && <span className="whitespace-nowrap text-xs leading-none text-gray-400 line-through">{vnd(p.oldPrice)}</span>}
              </div>
              {off > 0 && <span className="rounded-tile bg-brand-100 px-2.5 py-2 text-[13px] font-medium leading-none text-brand">-{off}%</span>}
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setQuick(true)}
          aria-label={`Xem nhanh ${p.name}`}
          title="Xem nhanh"
          className="absolute right-2.5 top-2.5 flex size-9 items-center justify-center rounded-full bg-white/90 text-ink-800 shadow-hairline transition-opacity hover:text-brand md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100"
        >
          <Eye size={18} />
        </button>
      </div>
      {/* Phần mở thêm khi rê chuột: nằm đè lên hàng bên dưới, không đẩy lưới */}
      <div className="pointer-events-none absolute inset-x-0 top-full z-10 hidden rounded-b-card bg-white px-3 pb-4 opacity-0 shadow-card transition-opacity [clip-path:inset(0_-20px_-20px_-20px)] group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 sm:px-5 md:block">
        {out ? (
          <button disabled className="h-11 w-full rounded-full bg-gray-400 text-sm font-medium text-white">Tạm hết hàng</button>
        ) : (
          <button
            type="button"
            onClick={() => addToCart(p.sku, 1, true, { ...p, available: stock })}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-brand text-sm font-medium text-white transition-colors hover:bg-brand-dark"
          >
            <ShoppingCart size={16} /> Thêm vào giỏ
          </button>
        )}
      </div>
      {quick && <QuickView p={p} onClose={() => setQuick(false)} />}
    </div>
  );
}

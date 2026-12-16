"use client";
import Link from "next/link";
import { useState } from "react";
import { Eye } from "lucide-react";
import type { Product } from "@/lib/data";
import { cx, discountPct, vnd } from "@/lib/format";
import { useShop } from "@/lib/store";
import { pill } from "./ui";
import { ProductCardImage } from "./ProductCardImage";
import { QuickView } from "./QuickView";

/**
 * Thẻ lớn ở giữa SpotlightBlock, cùng chức năng thẻ thường (ProductCard): rê chuột đổi ảnh, nút mắt xem nhanh,
 * nhãn Đặt trước / Hết hàng, rồi thêm nút "Thêm vào giỏ" luôn hiện (tồn lấy từ giỏ hàng nếu đã cập nhật).
 */
export function SpotlightCard({ p, className }: { p: Product; className?: string }) {
  const { addToCart, stockOf } = useShop();
  const [quick, setQuick] = useState(false);
  const stock = stockOf(p.sku, p.available);
  const out = stock === 0;
  const off = discountPct(p.price, p.oldPrice);
  return (
    <div className={cx("group relative flex min-w-0 flex-col gap-5 rounded-card bg-white p-4 shadow-card transition-transform hover:-translate-y-0.5 sm:p-5", className)}>
      <Link href={`/san-pham/${p.slug}`} className="flex flex-1 flex-col gap-5">
        <div className="relative overflow-hidden rounded-tile">
          <ProductCardImage images={p.images} alt={p.name} sizes="(max-width: 1100px) 100vw, 400px" />
          {p.isPreorder && !out && <span className="absolute left-2.5 top-2.5 rounded-tile bg-accent px-2.5 py-1 text-xs font-medium text-white">Đặt trước</span>}
          {out && <span className="absolute left-2.5 top-2.5 rounded-tile bg-ink-900 px-2.5 py-1 text-xs font-medium text-white">Hết hàng</span>}
        </div>
        <span className="line-clamp-3 text-sm font-medium leading-[22px] text-ink-800 group-hover:text-brand sm:text-[15px]">{p.name}</span>
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-col gap-1">
            <span className="whitespace-nowrap text-lg font-medium leading-none text-brand sm:text-xl">{vnd(p.price)}</span>
            {p.oldPrice && <span className="whitespace-nowrap text-xs leading-none text-gray-400 line-through">{vnd(p.oldPrice)}</span>}
          </div>
          {off > 0 && <span className="rounded-tile bg-brand-100 px-2.5 py-2 text-[13px] font-medium leading-none text-brand">-{off}%</span>}
        </div>
      </Link>
      <button
        type="button"
        onClick={() => setQuick(true)}
        aria-label={`Xem nhanh ${p.name}`}
        title="Xem nhanh"
        className="absolute right-6 top-6 flex size-9 items-center justify-center rounded-full bg-white/90 text-ink-800 shadow-hairline transition-opacity hover:text-brand sm:right-7 sm:top-7 md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100"
      >
        <Eye size={18} />
      </button>
      {out ? (
        <button disabled className={cx(pill("primary"), "mt-auto w-full bg-gray-400 hover:bg-gray-400")}>Tạm hết hàng</button>
      ) : (
        <button onClick={() => addToCart(p.sku, 1, true, { ...p, available: stock })} className={cx(pill("primary"), "mt-auto w-full")}>
          Thêm vào giỏ
        </button>
      )}
      {quick && <QuickView p={p} onClose={() => setQuick(false)} />}
    </div>
  );
}

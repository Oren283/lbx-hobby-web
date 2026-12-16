"use client";
import Link from "next/link";
import type { Product } from "@/lib/data";
import { cx, discountPct, vnd } from "@/lib/format";
import { useShop } from "@/lib/store";
import { Img, pill } from "./ui";

/** Thẻ lớn ở giữa SpotlightBlock: ảnh to, tên, giá, nút "Thêm vào giỏ" (tồn lấy từ giỏ hàng nếu đã cập nhật). */
export function SpotlightCard({ p, className }: { p: Product; className?: string }) {
  const { addToCart, stockOf } = useShop();
  const stock = stockOf(p.sku, p.available);
  const off = discountPct(p.price, p.oldPrice);
  return (
    <div className={cx("flex min-w-0 flex-col gap-5 rounded-card bg-white p-4 shadow-card sm:p-5", className)}>
      <Link href={`/san-pham/${p.slug}`} className="group flex flex-1 flex-col gap-5">
        <div className="relative">
          <Img className="aspect-square w-full rounded-tile tab:aspect-auto tab:h-[300px]" icon={48} src={p.images[0]} alt={p.name} sizes="(max-width: 1100px) 100vw, 360px" contain />
          {p.isPreorder && stock > 0 && <span className="absolute left-2.5 top-2.5 rounded-tile bg-accent px-2.5 py-1 text-xs font-medium text-white">Đặt trước</span>}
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
      {stock > 0 ? (
        <button onClick={() => addToCart(p.sku, 1, true, { ...p, available: stock })} className={cx(pill("primary"), "mt-auto w-full")}>
          Thêm vào giỏ
        </button>
      ) : (
        <button disabled className={cx(pill("primary"), "mt-auto w-full bg-gray-400 hover:bg-gray-400")}>Tạm hết hàng</button>
      )}
    </div>
  );
}

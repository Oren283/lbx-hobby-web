import Link from "next/link";
import type { Product } from "@/lib/data";
import { discountPct, vnd, cx } from "@/lib/format";
import { ProductCardImage } from "./ProductCardImage";

/** Product Card (figma node 2:57): 6px radius, card shadow, ảnh vuông, padding 16/20/20, gap 14. */
/** compact: tên 2 dòng (thẻ hẹp trong SpotlightBlock). */
export function ProductCard({ p, className, compact }: { p: Product; className?: string; compact?: boolean }) {
  const off = discountPct(p.price, p.oldPrice);
  const out = p.available === 0;
  return (
    <Link
      href={`/san-pham/${p.slug}`}
      className={cx(
        "group relative flex min-w-0 flex-col overflow-hidden rounded-card bg-white shadow-card transition-transform hover:-translate-y-0.5",
        out && "opacity-60",
        className,
      )}
    >
      <ProductCardImage images={p.images} alt={p.name} />
      {p.isPreorder && !out && <span className="absolute left-2.5 top-2.5 rounded-tile bg-accent px-2.5 py-1 text-xs font-medium text-white">Đặt trước</span>}
      {out && <span className="absolute right-2.5 top-2.5 rounded-tile bg-ink-900 px-2.5 py-1 text-xs font-medium text-white">Hết hàng</span>}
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
  );
}

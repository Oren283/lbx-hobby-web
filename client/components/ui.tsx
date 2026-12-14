import Image from "next/image";
import Link from "next/link";
import { ChevronRight, ImageIcon, Star } from "lucide-react";
import { cx } from "@/lib/format";

/** Cloudinary (CDN) thì để next/image tối ưu; ảnh khác (ảnh local khi dev) hiển thị nguyên bản. */
export const optimizable =(src: string) => src.startsWith("https://res.cloudinary.com/");

/**
 * Khung ảnh: nền placeholder (#E9EDF3 + glyph xám) luôn ở dưới, có `src` thì ảnh phủ lên (next/image, object-cover).
 * `sizes`: bề rộng hiển thị để trình duyệt tải đúng cỡ ảnh — đặt theo chỗ dùng.
 */
export function Img({
  className, icon = 36, src, alt = "", sizes = "(max-width: 768px) 50vw, 25vw", priority = false, contain = false,
}: { className?: string; icon?: number; src?: string; alt?: string; sizes?: string; priority?: boolean; /** hiện trọn ảnh (không cắt), chừa nền trắng */ contain?: boolean }) {
  return (
    <div className={cx("relative flex shrink-0 items-center justify-center overflow-hidden", contain && src ? "bg-white" : "bg-ph", className)}>
      {!(contain && src) && <ImageIcon size={icon} strokeWidth={1.5} className="text-slate-ph" />}
      {src && <Image src={src} alt={alt} fill sizes={sizes} preload={priority} unoptimized={!optimizable(src)} className={contain ? "object-contain" : "object-cover"} />}
    </div>
  );
}

export function SectionHead({ title, sub, href }: { title: string; sub?: string; href?: string }) {
  return (
    <div className="flex min-h-[35px] flex-wrap items-center gap-x-10 gap-y-2 self-stretch px-2.5">
      <h2 className="text-[22px] font-medium leading-none text-accent md:text-[28px]">{title}</h2>
      {sub && <span className="text-sm leading-none text-gray-500">•&nbsp; {sub}</span>}
      {href && (
        <Link href={href} className="ml-auto flex items-center gap-1 px-3 py-2 text-sm text-gray-700 transition-opacity hover:opacity-60">
          Xem tất cả <ChevronRight size={14} />
        </Link>
      )}
    </div>
  );
}

export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav className="flex flex-wrap items-center gap-x-[18px] gap-y-2 text-[15px] leading-[22px]">
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-[18px]">
          {i > 0 && <span className="text-ink-800">/</span>}
          {it.href ? (
            <Link href={it.href} className="text-ink-800 hover:text-brand">{it.label}</Link>
          ) : (
            <span className="text-gray-400">{it.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function Stars({ n, size = 16 }: { n: number; size?: number }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => {
        const on = i <= Math.round(n);
        return <Star key={i} size={size} className={on ? "fill-hobby text-hobby" : "text-gray-400"} />;
      })}
    </div>
  );
}

/** Nút pill theo design system: primary đỏ đặc, secondary trắng viền đỏ. */
export function pill(kind: "primary" | "secondary" | "tertiary" = "primary") {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60",
    kind === "primary" && "h-[46px] bg-brand px-6 text-[15px] font-medium text-white hover:bg-brand-dark",
    kind === "secondary" && "h-[46px] bg-white px-6 text-[15px] text-brand shadow-ring-brand hover:bg-brand-100/50",
    kind === "tertiary" && "px-4 py-2 text-xs text-brand shadow-ring-brand hover:bg-brand-100/50",
  );
}

export const inputCls =
  "h-11 w-full rounded-tile bg-white px-3.5 text-sm outline-none shadow-hairline placeholder:text-gray-400 focus:shadow-[inset_0_0_0_1px_var(--color-accent)]";

import type { Product } from "@/lib/data";
import { cx, releaseLabel } from "@/lib/format";

/** Dòng của khung đặc điểm: 3 dòng lấy từ chính sản phẩm, rồi tới specs admin nhập (API.md §2.1). */
export function specRows(p: Product): [string, string][] {
  const release = releaseLabel(p.releaseDate);
  const status = p.isPreorder ? `Hàng order${release ? ` (dự kiến ${release})` : ""}` : p.available > 0 ? "Có sẵn" : "Hết hàng";
  return [["Thương hiệu", p.brand], ["Mã sản phẩm", p.sku], ["Tình trạng", status], ...p.specs.map((s): [string, string] => [s.label, s.value])];
}

/** Bảng đặc điểm, dùng chung cho trang sản phẩm và LBX Bot (compact: khung chat hẹp). */
export function SpecTable({ p, compact }: { p: Product; compact?: boolean }) {
  return (
    <div className="overflow-hidden rounded-tile shadow-hairline">
      {specRows(p).map(([k, v], n) => (
        <div key={`${k}|${n}`} className={cx("flex", n % 2 ? "bg-white" : "bg-page", compact && "text-xs leading-4")}>
          <span className={cx("shrink-0 font-medium", compact ? "w-[92px] px-2.5 py-2" : "w-[140px] px-4 py-3.5 md:w-[200px]")}>{k}</span>
          <span className={cx("flex-1 text-gray-700", compact ? "px-2.5 py-2" : "px-4 py-3.5")}>{v}</span>
        </div>
      ))}
    </div>
  );
}

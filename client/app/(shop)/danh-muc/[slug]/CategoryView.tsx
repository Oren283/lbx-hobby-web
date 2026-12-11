"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { Product } from "@/lib/data";
import { cx } from "@/lib/format";
import { ProductCard } from "@/components/ProductCard";

const PRICE_RANGES: [string, number, number][] = [
  ["Dưới 500.000₫", 0, 500000],
  ["500.000₫ – 2.000.000₫", 500000, 2000000],
  ["2.000.000₫ – 10.000.000₫", 2000000, 10000000],
  ["Trên 10.000.000₫", 10000000, Infinity],
];
const SORTS: [string, (a: Product, b: Product) => number][] = [
  ["Mới nhất", () => 0],
  ["Tên A → Z", (a, b) => a.name.localeCompare(b.name, "vi")],
  ["Tên Z → A", (a, b) => b.name.localeCompare(a.name, "vi")],
  ["Giá tăng dần", (a, b) => a.price - b.price],
  ["Giá giảm dần", (a, b) => b.price - a.price],
  ["Bán chạy", (a, b) => b.sold - a.sold],
];

function Chk({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-2.5 text-left text-[15px] text-ink-800">
      <span className={cx("flex size-[18px] shrink-0 items-center justify-center rounded-[3px]", on ? "bg-brand" : "bg-white shadow-[inset_0_0_0_1.5px_var(--color-gray-400)]")}>
        {on && <Check size={12} className="text-white" />}
      </span>
      {label}
    </button>
  );
}

export function CategoryView({ title, products, intro }: { title: string; products: Product[]; intro?: ReactNode }) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [price, setPrice] = useState<number[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [inStock, setInStock] = useState(false);
  const [sort, setSort] = useState(0);
  const [sortOpen, setSortOpen] = useState(false);

  const allBrands = useMemo(() => [...new Set(products.map((p) => p.brand))].sort(), [products]);
  const nActive = price.length + brands.length + (inStock ? 1 : 0);
  const tog = <T,>(arr: T[], set: (v: T[]) => void, v: T) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const items = products
    .filter((p) => !price.length || price.some((i) => p.price >= PRICE_RANGES[i][1] && p.price < PRICE_RANGES[i][2]))
    .filter((p) => !brands.length || brands.includes(p.brand))
    .filter((p) => !inStock || p.available > 0)
    .sort(SORTS[sort][1]);

  return (
    <>
      <div className="flex min-h-[90px] flex-wrap items-center justify-between gap-3.5 bg-white py-4 pl-[26px] pr-[30px]">
        <h1 className="text-[26px] font-medium leading-tight text-accent md:text-[34px]">{title}</h1>
        <div className="flex items-center gap-3 text-[17px]">
          <button onClick={() => setFilterOpen(!filterOpen)} className="flex items-center gap-3">
            Lọc
            <span className="flex size-[30px] items-center justify-center rounded-full bg-brand text-base text-white">{nActive}</span>
          </button>
          <span className="w-6 md:w-10" />
          <span className="hidden text-gray-350 sm:inline">Sắp xếp</span>
          <div className="relative">
            <button onClick={() => setSortOpen(!sortOpen)} className="flex items-center gap-3 whitespace-nowrap">
              {SORTS[sort][0]} <ChevronDown size={16} />
            </button>
            {sortOpen && (
              <div className="absolute right-0 top-full z-20 mt-2 w-48 rounded-card bg-white py-1 shadow-card ring-1 ring-line">
                {SORTS.map(([l], i) => (
                  <button key={l} onClick={() => { setSort(i); setSortOpen(false); }} className={cx("block w-full px-4 py-2 text-left text-sm hover:bg-page", i === sort && "text-brand")}>
                    {l}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      {filterOpen && (
        <div className="grid gap-6 bg-white px-[26px] py-5 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
          <div className="flex flex-col gap-2.5">
            <span className="mb-1 text-[15px] font-semibold text-ink-900">Khoảng giá</span>
            {PRICE_RANGES.map(([l], i) => <Chk key={l} on={price.includes(i)} label={l} onClick={() => tog(price, setPrice, i)} />)}
          </div>
          <div className="flex flex-col gap-2.5">
            <span className="mb-1 text-[15px] font-semibold text-ink-900">Thương hiệu</span>
            {allBrands.map((b) => <Chk key={b} on={brands.includes(b)} label={b} onClick={() => tog(brands, setBrands, b)} />)}
          </div>
          <div className="flex flex-col gap-2.5">
            <span className="mb-1 text-[15px] font-semibold text-ink-900">Tình trạng</span>
            <Chk on={inStock} label="Chỉ hiện sản phẩm còn hàng" onClick={() => setInStock(!inStock)} />
            {nActive > 0 && (
              <button onClick={() => { setPrice([]); setBrands([]); setInStock(false); }} className="mt-2 w-fit text-sm text-accent underline">
                Xóa bộ lọc
              </button>
            )}
          </div>
        </div>
      )}
      {intro}
      {nActive > 0 && <span className="px-2.5 text-sm text-gray-500">{items.length} / {products.length} sản phẩm</span>}
      {items.length ? (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-2.5 tab:grid-cols-4">
          {items.map((p) => <ProductCard key={p.sku} p={p} />)}
        </div>
      ) : (
        <span className="px-2.5 text-[13px] text-gray-500">{nActive ? "Không có sản phẩm phù hợp với bộ lọc." : "Sản phẩm đang được cập nhật..."}</span>
      )}
    </>
  );
}

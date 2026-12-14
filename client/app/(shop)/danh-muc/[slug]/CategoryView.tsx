"use client";
import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { Product } from "@/lib/data";
import { cx } from "@/lib/format";
import { ProductCard } from "@/components/ProductCard";

const SORTS: [string, (a: Product, b: Product) => number][] = [
  ["Mới nhất", () => 0],
  ["Giá tăng dần", (a, b) => a.price - b.price],
  ["Giá giảm dần", (a, b) => b.price - a.price],
  ["Bán chạy", (a, b) => b.sold - a.sold],
];

export function CategoryView({ title, products, intro }: { title: string; products: Product[]; intro?: ReactNode }) {
  const [sort, setSort] = useState(0);
  const [sortOpen, setSortOpen] = useState(false);
  const items = [...products].sort(SORTS[sort][1]);

  return (
    <>
      <div className="flex min-h-[90px] flex-wrap items-center justify-between gap-3.5 bg-white py-4 pl-[26px] pr-[30px]">
        <h1 className="text-[26px] font-medium leading-tight text-accent md:text-[34px]">{title}</h1>
        <div className="flex items-center gap-3 text-[17px]">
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
      {intro}
      {items.length ? (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-2.5 tab:grid-cols-4">
          {items.map((p) => <ProductCard key={p.sku} p={p} />)}
        </div>
      ) : (
        <span className="px-2.5 text-[13px] text-gray-500">Sản phẩm đang được cập nhật...</span>
      )}
    </>
  );
}

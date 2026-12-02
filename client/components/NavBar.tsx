"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Menu, PhoneCall } from "lucide-react";
import type { Category } from "@/lib/data";
import { cx } from "@/lib/format";

const LINKS: [string, string][] = [
  ["Trang chủ", "/"],
  ["Sản phẩm", "/danh-muc/tat-ca"],
  ["Hàng mới về", "/danh-muc/hang-moi-ve"],
  ["Hàng Order", "/danh-muc/hang-order"],
  ["Tin tức", "/tin-tuc"],
  ["Hệ Thống Cửa Hàng", "/cua-hang"],
  ["Kiểm tra đơn hàng", "/tai-khoan/don-hang"],
];

/** Thanh menu đỏ 60px dưới header (Shared.jsx → NavBar). */
export function NavBar({ categories }: { categories: Category[] }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set()); // danh mục đang mở con (chạm trên điện thoại)
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const path = usePathname();
  useEffect(() => {
    setOpen(false);
    setExpanded(new Set());
  }, [path]);
  const roots = categories.filter((c) => !c.parent && c.showInMenu);
  return (
    <div className="relative z-30 bg-brand">
      <div className="mx-auto flex h-[52px] max-w-page items-center gap-7 px-3.5 md:h-[60px] md:pr-4">
        <button onClick={() => setOpen(!open)} className="flex shrink-0 items-center gap-3 text-white md:w-[260px] md:gap-5 2xl:w-[410px]" aria-expanded={open}>
          <Menu size={26} />
          <span className="hidden whitespace-nowrap text-[17px] font-medium sm:inline">Danh mục sản phẩm</span>
        </button>
        <nav className="no-scrollbar flex flex-1 items-center gap-7 overflow-x-auto 2xl:gap-[50px]">
          {LINKS.map(([l, href]) => (
            <Link key={href} href={href} className="shrink-0 whitespace-nowrap text-[15px] font-medium text-white transition-opacity hover:opacity-80 md:text-[17px]">
              {l}
            </Link>
          ))}
        </nav>
        <a href="tel:0326186094" className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap text-[17px] text-white 2xl:flex">
          <PhoneCall size={20} /> Hotline: <b className="font-bold">0326186094</b>
        </a>
      </div>
      {open && (
        <>
          <div className="fixed inset-0 z-0" onClick={() => setOpen(false)} />
          <div className="absolute left-0 right-0 top-full z-10 mx-auto max-w-page px-3.5">
            <div className="w-full max-w-[410px] rounded-b-card bg-white py-2 shadow-card ring-1 ring-line">
              {roots.map((c) => (
                <MenuNode key={c.id} c={c} depth={0} categories={categories} expanded={expanded} toggle={toggle} />
              ))}
              <Link href="/danh-muc/tat-ca" className="flex items-center gap-1 border-t border-line px-5 py-3 text-sm text-accent">
                Xem tất cả sản phẩm <ChevronDown size={14} className="-rotate-90" />
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Một dòng trong menu danh mục, đệ quy theo cây nhiều cấp.
 * Danh mục gốc: rê chuột (máy tính) hiện cấp con kế tiếp. Mọi cấp: nút mũi tên mở/thu bằng chạm.
 */
function MenuNode({ c, depth, categories, expanded, toggle }: { c: Category; depth: number; categories: Category[]; expanded: Set<string>; toggle: (id: string) => void }) {
  const kids = categories.filter((k) => k.parent === c.id && k.showInMenu);
  const isOpen = expanded.has(c.id);
  const root = depth === 0;
  return (
    <div className={cx(root && "group relative")}>
      <div className={cx("flex items-center", root && "hover:bg-page")}>
        <Link
          href={`/danh-muc/${c.slug}`}
          className={cx("flex-1 pr-2 hover:text-brand", root ? "py-3 pl-5 text-[15px] text-gray-700" : "py-1.5 text-sm text-gray-500")}
        >
          {c.name}
        </Link>
        {kids.length > 0 && (
          <button
            type="button"
            onClick={() => toggle(c.id)}
            aria-expanded={isOpen}
            aria-label={`${isOpen ? "Thu gọn" : "Xem"} danh mục con của ${c.name}`}
            className={cx("flex shrink-0 items-center justify-center text-gray-500 hover:text-brand", root ? "size-11" : "size-9")}
          >
            <ChevronRight size={root ? 16 : 14} className={cx("transition-transform", isOpen && "rotate-90")} />
          </button>
        )}
      </div>
      {kids.length > 0 && (
        <div className={cx(root ? "pb-1 pl-8 group-hover:block" : "pl-4", isOpen ? "block" : "hidden")}>
          {kids.map((k) => (
            <MenuNode key={k.id} c={k} depth={depth + 1} categories={categories} expanded={expanded} toggle={toggle} />
          ))}
        </div>
      )}
    </div>
  );
}

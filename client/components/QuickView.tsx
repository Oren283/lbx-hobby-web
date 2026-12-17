"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import type { Product } from "@/lib/data";
import { cx, discountPct, releaseLabel, vnd } from "@/lib/format";
import { useShop } from "@/lib/store";
import { Img, pill } from "./ui";

/**
 * Xem nhanh sản phẩm từ thẻ (không rời trang): ảnh + ảnh nhỏ, thương hiệu, mã, giá, số lượng, thêm vào giỏ / mua ngay.
 * Render qua portal vì thẻ có transform khi rê chuột (fixed bên trong sẽ bị lệch). Esc / bấm nền để đóng.
 */
export function QuickView({ p, onClose }: { p: Product; onClose: () => void }) {
  const { stockOf, refreshStock, addToCart } = useShop();
  const router = useRouter();
  const [i, setI] = useState(0);
  const [q, setQ] = useState(1);
  const [added, setAdded] = useState(false);
  useEffect(() => {
    refreshStock([p.sku]);
  }, [p.sku, refreshStock]);
  const pics = p.images.slice(0, 8);
  const n = pics.length;
  const go = (d: number) => n > 1 && setI((c) => (c + d + n) % n);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && n > 1) setI((c) => (c - 1 + n) % n);
      else if (e.key === "ArrowRight" && n > 1) setI((c) => (c + 1) % n);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [onClose, n]);

  const stock = stockOf(p.sku, p.available);
  const out = stock === 0;
  const off = discountPct(p.price, p.oldPrice);
  const deposit = p.deposit && p.deposit < p.price ? p.deposit : 0;
  const release = releaseLabel(p.releaseDate);
  const item = { ...p, available: stock };
  const arrow = "absolute top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-gray-700 shadow-hairline hover:bg-white hover:text-brand";
  const qb = "flex flex-1 items-center justify-center self-stretch text-lg text-gray-700";

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Xem nhanh ${p.name}`} className="fixed inset-0 z-[110] flex items-center justify-center bg-black/55 p-3 md:p-8" onClick={onClose}>
      <button onClick={onClose} aria-label="Đóng" className="absolute right-3 top-3 flex size-10 items-center justify-center rounded-full text-white ring-2 ring-white/80 hover:bg-white/10 md:right-6 md:top-6">
        <X size={20} />
      </button>
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-full w-full max-w-[1100px] flex-col gap-6 overflow-y-auto rounded-xl bg-white p-4 md:flex-row md:gap-10 md:p-8">
        <div className="flex w-full shrink-0 flex-col gap-3 md:w-[46%]">
          <div className="relative">
            <Img className="aspect-square w-full rounded-tile" icon={48} src={pics[i]} alt={`${p.name} – ảnh ${i + 1}`} sizes="(max-width: 768px) 100vw, 500px" contain />
            {n > 1 && (
              <>
                <button onClick={() => go(-1)} aria-label="Ảnh trước" className={cx(arrow, "left-2")}><ChevronLeft size={20} /></button>
                <button onClick={() => go(1)} aria-label="Ảnh sau" className={cx(arrow, "right-2")}><ChevronRight size={20} /></button>
                <span className="absolute bottom-2 right-2 rounded-full bg-black/55 px-2.5 py-1 text-xs text-white">{i + 1} / {n}</span>
              </>
            )}
          </div>
          {pics.length > 1 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto">
              {pics.map((src, k) => (
                <button key={src + k} onClick={() => setI(k)} aria-label={`Xem ảnh ${k + 1}`} className={cx("shrink-0 rounded-sm", k === i && "shadow-[inset_0_0_0_2px_var(--color-accent)]")}>
                  <Img className={cx("size-16 rounded-sm", k === i && "opacity-90")} icon={20} src={src} sizes="64px" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3.5">
          <h2 className="text-[22px] font-medium leading-8 text-ink-900 md:text-[32px] md:leading-[42px]">{p.name}</h2>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-gray-700">
            <span>Thương hiệu: {p.category ? <Link href={`/danh-muc/${p.category}`} onClick={onClose} className="font-medium text-ink-900 underline">{p.brand}</Link> : <span className="font-medium text-ink-900">{p.brand}</span>}</span>
            <span>Mã sản phẩm: {p.sku}</span>
          </div>
          <hr className="border-line" />
          {p.isPreorder && (deposit > 0 || release) && (
            <div className="flex flex-col gap-1 text-sm text-gray-700">
              <span className="w-fit rounded-tile bg-accent/10 px-2 py-0.5 text-[13px] font-medium text-accent">Hàng đặt trước</span>
              {deposit > 0 && <span>Cọc: <b className="font-medium text-ink-900">{vnd(deposit)}</b></span>}
              {release && <span>Thời gian phát hành: {release}</span>}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[28px] font-medium leading-none text-brand md:text-[32px]">{vnd(p.price)}</span>
            {p.oldPrice && <span className="text-base text-gray-400 line-through">{vnd(p.oldPrice)}</span>}
            {off > 0 && <span className="ml-1 rounded-tile bg-brand-100 px-2 py-[7px] text-[17px] font-medium leading-none text-brand">-{off}%</span>}
          </div>
          <hr className="border-dashed border-line" />
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-[140px] items-center rounded-tile shadow-hairline">
              <button className={qb} onClick={() => setQ(Math.max(1, q - 1))} aria-label="Giảm">−</button>
              <span className={qb}>{out ? 0 : q}</span>
              <button className={qb} onClick={() => setQ(Math.min(stock || 1, q + 1))} aria-label="Tăng">+</button>
            </div>
            <span className={cx("text-sm font-medium", out ? "text-brand" : deposit ? "text-accent" : stock <= 3 ? "text-warn" : "text-ok")}>
              {out ? "Hết hàng" : deposit ? "Nhận đặt trước" : stock <= 3 ? "Sắp hết hàng" : "Còn hàng"}
            </span>
          </div>
          {out ? (
            <button disabled className="h-[46px] rounded-full bg-gray-400 text-[15px] font-medium text-white">Tạm hết hàng</button>
          ) : (
            <>
              <button
                onClick={() => { addToCart(p.sku, q, false, item); setAdded(true); setTimeout(() => setAdded(false), 2000); }}
                className={pill("primary")}
              >
                {added && <Check size={18} />} {added ? "Đã thêm vào giỏ" : deposit ? "Thêm vào giỏ (đặt trước)" : "Thêm vào giỏ hàng"}
              </button>
              <button onClick={() => { addToCart(p.sku, q, false, item); onClose(); router.push("/thanh-toan"); }} className={pill("secondary")}>
                {deposit ? `Đặt cọc ngay · ${vnd(deposit * q)}` : "Mua ngay"}
              </button>
            </>
          )}
          <Link href={`/san-pham/${p.slug}`} onClick={onClose} className="flex w-fit items-center gap-1.5 text-sm text-brand hover:underline">
            Xem chi tiết sản phẩm <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    </div>,
    document.body,
  );
}

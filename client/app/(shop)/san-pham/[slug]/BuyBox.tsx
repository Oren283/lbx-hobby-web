"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Bell, Check, CreditCard, Heart, MapPin, Phone, RefreshCw, ShoppingBag, Truck } from "lucide-react";
import type { Product, Store } from "@/lib/data";
import { discountPct, releaseLabel, vnd, cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { pill } from "@/components/ui";
import { PromoStrip } from "@/components/PromoPicker";
import { FlashTimer } from "./FlashTimer";

export function BuyBox({ p, stores }: { p: Product; stores: Store[] }) {
  const { stockOf, refreshStock, addToCart, wishlist, toggleWish } = useShop();
  const router = useRouter();
  const [q, setQ] = useState(1);
  const [added, setAdded] = useState(false);
  // Trang được cache 60 giây nên lấy lại số lượng có thể bán mới nhất khi mở
  useEffect(() => {
    refreshStock([p.sku]);
  }, [p.sku, refreshStock]);
  const stock = stockOf(p.sku, p.available);
  const out = stock === 0;
  const liked = wishlist.includes(p.sku);
  // Đồng hồ về 0 thì đổi ngay sang giá thường, không cần tải lại trang
  const [flashOver, setFlashOver] = useState(false);
  const flash = flashOver ? undefined : p.flash;
  const price = flashOver && p.flash ? p.flash.price : p.price;
  const oldPrice = flashOver && p.flash ? p.flash.oldPrice : p.oldPrice;
  const off = discountPct(price, oldPrice);
  // Hàng đặt trước có cọc (server chỉ trả deposit khi áp dụng được)
  const deposit = p.deposit && p.deposit < price ? p.deposit : 0;
  const release = releaseLabel(p.releaseDate);
  const qb = "flex flex-1 items-center justify-center self-stretch text-lg text-gray-700";
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3.5">
      <h1 className="text-[22px] font-medium leading-[32px] text-ink-900 md:text-[30px] md:leading-10">{p.name}</h1>
      <div className="flex items-center gap-5 px-2.5 text-[13px]">
        <span className="flex items-center gap-1.5 text-accent"><ShoppingBag size={14} /> {p.sold} lượt mua</span>
        <button onClick={() => toggleWish(p.sku)} className="flex items-center gap-1.5 text-brand">
          <Heart size={15} className={liked ? "fill-brand" : ""} /> {liked ? "Đã yêu thích" : "Yêu thích"}
        </button>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-gray-700">
        <span>Thương hiệu: {p.category ? <Link href={`/danh-muc/${p.category}`} className="text-ink-900 underline">{p.brand}</Link> : <span className="text-ink-900">{p.brand}</span>}</span>
        <span>Mã sản phẩm: {p.sku}</span>
      </div>
      <hr className="border-line" />
      {p.isPreorder && (deposit > 0 || release) && (
        <div className="flex flex-col gap-1 text-[15px] leading-6 text-gray-700">
          <span className="w-fit rounded-tile bg-accent/10 px-2 py-0.5 text-[13px] font-medium text-accent">Hàng đặt trước</span>
          {deposit > 0 && <span>Giá: {vnd(price)}</span>}
          {deposit > 0 && <span>Cọc: <b className="font-medium text-ink-900">{vnd(deposit)}</b></span>}
          {release && <span>Thời gian phát hành: {release}</span>}
        </div>
      )}
      <div className={cx(flash && "overflow-hidden rounded-card border border-brand")}>
        {flash && <FlashTimer startsAt={flash.startsAt} endsAt={flash.endsAt} onEnd={() => setFlashOver(true)} />}
        <div className={cx("flex flex-wrap items-center gap-1.5", flash && "px-2.5 py-4")}>
          <span className="text-[28px] font-medium leading-none text-brand md:text-[32px]">{vnd(price)}</span>
          {oldPrice && <span className="text-base text-gray-400 line-through">{vnd(oldPrice)}</span>}
          {off > 0 && <span className="ml-2 rounded-tile bg-brand-100 px-2 py-[7px] text-[17px] font-medium leading-none text-brand">-{off}%</span>}
        </div>
      </div>
      <PromoStrip />
      <hr className="border-line" />
      <div className="flex items-center gap-3.5">
        <div className="flex h-11 w-[140px] items-center rounded-tile shadow-hairline">
          <button className={qb} onClick={() => setQ(Math.max(1, q - 1))} aria-label="Giảm">−</button>
          <span className={qb}>{out ? 0 : q}</span>
          <button className={qb} onClick={() => setQ(Math.min(stock || 1, q + 1))} aria-label="Tăng">+</button>
        </div>
        <span className={cx("text-sm font-medium", out ? "text-brand" : deposit ? "text-accent" : stock <= 3 ? "text-warn" : "text-ok")}>
          {out ? "Hết hàng" : deposit ? "Nhận đặt trước" : stock <= 3 ? `Sắp hết hàng · còn ${stock}` : "Còn hàng"}
        </span>
      </div>
      {out ? (
        <>
          <button disabled className="h-[46px] rounded-full bg-gray-400 text-[15px] font-medium text-white">Tạm hết hàng</button>
          <button onClick={() => !liked && toggleWish(p.sku)} className={pill("secondary")}>
            <Bell size={16} /> {liked ? "Đã lưu, kiểm tra lại trong mục Yêu thích" : "Lưu vào Yêu thích để theo dõi"}
          </button>
        </>
      ) : (
        <>
          <button
            onClick={() => { addToCart(p.sku, q, true, { ...p, price, oldPrice, available: stock }); setAdded(true); setTimeout(() => setAdded(false), 2000); }}
            className={pill("primary")}
          >
            {added && <Check size={18} />} {added ? "Đã thêm vào giỏ" : deposit ? "Thêm vào giỏ (đặt trước)" : "Thêm vào giỏ hàng"}
          </button>
          <button onClick={() => { addToCart(p.sku, q, false, { ...p, price, oldPrice, available: stock }); router.push("/thanh-toan"); }} className={pill("secondary")}>
            {deposit ? `Đặt cọc ngay · ${vnd(deposit * q)}` : "Mua ngay"}
          </button>
        </>
      )}
      <div className="flex items-center gap-2 py-2">
        <MapPin size={16} className="text-gray-400" />
        <span className="text-[15px] font-medium">Chi nhánh</span>
      </div>
      {stores.map((s) => (
        <div key={s.id} className="flex flex-col gap-2 rounded-tile p-4 shadow-hairline">
          <div className="flex items-center gap-2"><MapPin size={16} className="text-gray-400" /><span className="text-[15px] font-medium">{s.name}</span></div>
          <div className="flex flex-col gap-2 px-6">
            <span className="text-[13px] leading-5 text-gray-500">{s.address}</span>
            <a href={`tel:${s.phone}`} className="flex items-center gap-1.5 text-[13px] text-brand"><Phone size={14} /> {s.phone}</a>
          </div>
        </div>
      ))}
      <Link href="/cua-hang" className="flex items-center gap-1.5 text-[13px] text-brand">Xem tất cả cửa hàng <ArrowRight size={14} /></Link>
      <div className="flex flex-col gap-3.5 py-4">
        {[
          [Truck, "Giao hàng miễn phí trong 24h (chỉ áp dụng khu vực nội thành)"],
          [CreditCard, "Trả góp lãi suất 0% qua thẻ tín dụng Visa, Master, JCB"],
          [RefreshCw, "Đổi trả miễn phí trong 30 ngày"],
        ].map(([I, t]) => {
          const Icon = I as typeof Truck;
          return (
            <div key={t as string} className="flex items-start gap-3">
              <Icon size={16} className="mt-1 shrink-0 text-gray-400" />
              <span className="text-[15px] leading-6 text-gray-700">{t as string}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

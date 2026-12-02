"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Clock, LogIn, Minus, NotebookPen, Plus, ShoppingBag, X } from "lucide-react";
import { vnd, cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { Img } from "./ui";

/** Giỏ hàng dạng drawer bên phải, rộng 650px (Cart.jsx). */
export function CartDrawer() {
  const { drawerOpen: open, setDrawerOpen, cartProducts, setQty, removeFromCart, subtotal } = useShop();
  const router = useRouter();
  const [anim, setAnim] = useState(false);
  useEffect(() => {
    if (open) requestAnimationFrame(() => setAnim(true));
    else setAnim(false);
    document.body.style.overflow = open ? "hidden" : "";
  }, [open]);
  if (!open) return null;
  const close = () => setDrawerOpen(false);
  return (
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal aria-label="Giỏ hàng">
      <div onClick={close} className={cx("absolute inset-0 bg-black/45 transition-opacity duration-300", anim ? "opacity-100" : "opacity-0")} />
      <aside className={cx("absolute inset-y-0 right-0 flex w-[650px] max-w-full flex-col bg-white transition-transform duration-300", anim ? "translate-x-0" : "translate-x-full")}>
        <div className="flex h-20 shrink-0 items-center justify-between border-b border-line pl-5 pr-[22px]">
          <span className="text-[26px] leading-none text-ink-900 md:text-[32px]">Giỏ hàng</span>
          <button onClick={close} aria-label="Đóng" className="flex size-10 items-center justify-center rounded-full text-gray-500 shadow-hairline">
            <X size={18} />
          </button>
        </div>
        {cartProducts.length === 0 ? (
          <div className="flex flex-1 flex-col items-center gap-5 px-5 pt-14 text-center">
            <div className="relative flex h-[260px] w-[320px] max-w-full items-center justify-center rounded-lg bg-ph">
              <ShoppingBag size={110} strokeWidth={1.25} className="text-accent-700" />
              <span className="absolute left-[185px] top-[60px] flex size-[34px] items-center justify-center rounded-full bg-brand text-xl font-bold text-white">0</span>
            </div>
            <span className="mt-6 text-[26px] font-semibold text-ink-900 md:text-[34px]">Giỏ hàng chưa có gì!</span>
            <span className="text-base text-ink-800">Hãy tìm sản phẩm ưng ý và thêm vào giỏ hàng bạn nhé</span>
            <button onClick={() => { close(); router.push("/"); }} className="h-[54px] rounded-full bg-brand px-[26px] text-base font-semibold text-white hover:bg-brand-dark">
              Tiếp tục mua sắm
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-5 pt-5">
              {cartProducts.map((l, i) => (
                <div key={l.sku} className={cx("mb-5 flex gap-4 pb-5", i < cartProducts.length - 1 && "border-b border-line")}>
                  <Img className="size-[54px] rounded-sm shadow-hairline" icon={18} src={l.p.images[0]} alt={l.p.name} sizes="54px" />
                  <div className="flex min-w-0 flex-1 flex-col gap-3.5">
                    <Link href={`/san-pham/${l.p.slug}`} onClick={close} className="text-[15px] font-medium leading-[24px] text-ink-900 hover:text-brand md:text-base">
                      {l.p.name}
                    </Link>
                    <span className="text-base font-medium leading-none text-brand">{vnd(l.p.price)}</span>
                  </div>
                  <div className="flex flex-col items-end gap-3.5 pt-2">
                    <button onClick={() => removeFromCart(l.sku)} aria-label="Xóa" className="text-gray-400 hover:text-brand">
                      <X size={16} />
                    </button>
                    <div className="flex h-10 w-[120px] items-center rounded-tile shadow-hairline">
                      <button onClick={() => setQty(l.sku, l.qty - 1)} className="flex w-[38px] justify-center" aria-label="Giảm"><Minus size={18} /></button>
                      <input
                        value={l.qty}
                        inputMode="numeric"
                        onChange={(e) => setQty(l.sku, parseInt(e.target.value.replace(/\D/g, ""), 10) || 1)}
                        className="w-11 bg-transparent text-center text-base font-medium text-ink-900 outline-none"
                      />
                      <button onClick={() => setQty(l.sku, l.qty + 1)} className="flex w-[38px] justify-center" aria-label="Tăng"><Plus size={18} /></button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="px-5 pb-5">
              <div className="flex border-y border-dashed border-line py-[18px]">
                {[
                  [Clock, "Hẹn giờ nhận hàng"],
                  [NotebookPen, "Ghi chú đơn hàng"],
                ].map(([Ic, l]) => {
                  const I = Ic as typeof Clock;
                  return (
                    <div key={l as string} className="flex flex-1 flex-col items-center gap-2.5">
                      <I size={20} className="text-ink-800" />
                      <span className="text-sm text-gray-500 md:text-base">{l as string}</span>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-start justify-between pb-6 pt-5">
                <span className="text-[17px] font-medium text-ink-900">TỔNG CỘNG</span>
                <div className="flex flex-col items-end gap-2">
                  <span className="text-[17px] font-medium text-brand">{vnd(subtotal)}</span>
                  <span className="text-sm text-gray-400">Nhập mã giảm giá ở trang thanh toán</span>
                </div>
              </div>
              <button
                onClick={() => { close(); router.push("/thanh-toan"); }}
                className="flex h-[62px] w-full items-center justify-center gap-2.5 rounded-full bg-brand text-[17px] font-medium text-white hover:bg-brand-dark"
              >
                THANH TOÁN <LogIn size={18} />
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

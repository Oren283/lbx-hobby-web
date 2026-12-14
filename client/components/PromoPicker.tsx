"use client";
import { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight, Ticket } from "lucide-react";
import { cx, vnd } from "@/lib/format";
import { promos as loadPromos, type PublicPromo } from "@/lib/remote";
import { useShop } from "@/lib/store";

/** Mã khách chọn được lúc này (gọi ở trình duyệt nên luôn mới). Lỗi mạng → coi như không có mã. */
export function usePromos() {
  const [list, setList] = useState<PublicPromo[]>([]);
  useEffect(() => {
    let alive = true;
    loadPromos().then((l) => alive && setList(l), () => {});
    return () => {
      alive = false;
    };
  }, []);
  return list;
}

const day = (iso: string) => iso.split("-").reverse().join("/");
const minText = (p: PublicPromo) => (p.minOrder > 0 ? `cho đơn hàng từ ${vnd(p.minOrder)}` : "cho mọi đơn hàng");
const describe = (p: PublicPromo) =>
  p.type === "FREESHIP" ? `Miễn phí vận chuyển ${minText(p)}.` : `Giảm ${p.type === "PERCENT" ? `${p.value}%` : vnd(p.value)} ${minText(p)}.`;

/** Ngăn kéo "Chọn mã giảm giá". Chọn mã chỉ ghi nhớ; server kiểm tra lại khi báo giá và đặt hàng. */
export function PromoDrawer({ list, onClose, onPick }: { list: PublicPromo[]; onClose: () => void; onPick?: (code: string) => void }) {
  const { promoCode, setPromoCode } = useShop();
  const [open, setOpen] = useState("");
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = "";
    };
  }, [onClose]);
  const pick = (code: string) => {
    setPromoCode(code);
    onPick?.(code);
    onClose();
  };
  return (
    <div className="fixed inset-0 z-[110]" role="dialog" aria-modal aria-label="Chọn mã giảm giá">
      <div onClick={onClose} className="absolute inset-0 bg-black/45" />
      <aside className="absolute inset-y-0 right-0 flex w-[580px] max-w-full flex-col bg-white">
        <div className="flex h-20 shrink-0 items-center gap-3 px-5">
          <button onClick={onClose} aria-label="Đóng" className="flex size-9 items-center justify-center"><ArrowLeft size={26} /></button>
          <span className="text-[24px] font-semibold md:text-[30px]">Chọn mã giảm giá</span>
        </div>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto bg-page p-4 md:p-8">
          {!list.length && <p className="text-center text-sm text-gray-500">Hiện chưa có mã giảm giá nào.</p>}
          {list.map((p) => (
            <div key={p.code} className="flex flex-col gap-3 rounded-card bg-white p-4 md:p-6">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold text-accent">{p.code}</span>
                <span className="text-sm text-gray-500">HSD: {day(p.expiresAt)}</span>
              </div>
              <p className="text-[15px] leading-6">{describe(p)}</p>
              {open === p.code && (
                <ul className="list-disc pl-5 text-[13px] leading-6 text-gray-700">
                  <li>{p.minOrder > 0 ? `Đơn hàng tối thiểu ${vnd(p.minOrder)} (chưa tính phí vận chuyển).` : "Không yêu cầu giá trị tối thiểu."}</li>
                  <li>Dùng đến hết ngày {day(p.expiresAt)}.</li>
                  <li>Mỗi đơn hàng dùng một mã.</li>
                  {p.limited && <li>Số lượt dùng có hạn.</li>}
                </ul>
              )}
              <div className="flex gap-3 border-t border-dashed border-line pt-3">
                <button onClick={() => setOpen(open === p.code ? "" : p.code)} aria-expanded={open === p.code} className="h-[42px] flex-1 rounded-full border border-brand text-sm text-brand">
                  Điều kiện
                </button>
                <button onClick={() => pick(p.code)} className={cx("h-[42px] flex-1 rounded-full text-sm", promoCode === p.code ? "bg-brand-100 text-brand" : "bg-brand text-white")}>
                  {promoCode === p.code ? "Đã chọn" : "Dùng mã"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}

/** Khung "Mã giảm giá" ở trang sản phẩm; không có mã nào thì ẩn. */
export function PromoStrip() {
  const list = usePromos();
  const { promoCode } = useShop();
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  return (
    <div className="flex flex-col gap-2.5 rounded-card border border-brand-100 p-4">
      <span className="text-sm font-medium text-brand">Mã giảm giá</span>
      <div className="flex flex-wrap gap-2.5">
        {list.slice(0, 3).map((p) => (
          <button key={p.code} onClick={() => setOpen(true)} className={cx("flex h-10 items-center gap-2 rounded-tile bg-white px-3 text-sm font-medium shadow-hairline", promoCode === p.code && "shadow-ring-brand")}>
            <Ticket size={15} /> {p.code}
          </button>
        ))}
        <button onClick={() => setOpen(true)} aria-label="Xem tất cả mã giảm giá" className="flex size-10 items-center justify-center rounded-tile bg-white shadow-hairline">
          <ChevronRight size={16} />
        </button>
      </div>
      {open && <PromoDrawer list={list} onClose={() => setOpen(false)} />}
    </div>
  );
}

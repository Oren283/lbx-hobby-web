import Link from "next/link";
import { Gift, MessageCircle, Phone } from "lucide-react";

/** Floating Contact: 3 nút tròn 56px (Phone đỏ, Zalo xanh, Messenger xanh) cố định mép phải. */
export function FloatingContact() {
  const b = "flex size-12 items-center justify-center rounded-full text-white shadow-float transition-transform hover:scale-105 md:size-14";
  return (
    <div className="fixed bottom-24 right-3 z-40 flex flex-col gap-3 md:right-5">
      <a href="tel:0326186094" aria-label="Gọi hotline" className={`${b} bg-brand`}>
        <Phone size={22} />
      </a>
      <a href="https://zalo.me/0326186094" target="_blank" rel="noreferrer" aria-label="Zalo" className={`${b} bg-accent text-[13px] font-bold`}>
        Zalo
      </a>
      <a href="https://m.me/" target="_blank" rel="noreferrer" aria-label="Messenger" className={`${b} bg-fb`}>
        <MessageCircle size={24} />
      </a>
    </div>
  );
}

/** Member Pill: pill xanh góc dưới trái "Thành viên thân thiết". */
export function MemberPill() {
  return (
    <Link
      href="/tai-khoan"
      className="fixed bottom-4 left-3 z-40 flex h-10 items-center gap-2 rounded-full bg-fb pl-2 pr-4 text-sm font-medium text-white shadow-float md:left-5 md:h-12 md:text-[15px]"
    >
      <span className="flex size-7 items-center justify-center rounded-full bg-white/20 md:size-8">
        <Gift size={18} />
      </span>
      <span className="hidden sm:inline">Thành viên thân thiết</span>
    </Link>
  );
}

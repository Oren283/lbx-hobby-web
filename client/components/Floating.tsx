import { MessageCircle, Phone } from "lucide-react";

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

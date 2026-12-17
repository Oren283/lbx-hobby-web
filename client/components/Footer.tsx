"use client";
import Link from "next/link";
import { useState } from "react";
import { Mail, MapPin, Phone, BadgeCheck } from "lucide-react";
import { Logo } from "@/components/Logo";
import type { Store } from "@/lib/data";

const SUPPORT: [string, string][] = [
  ["Hệ thống cửa hàng", "/cua-hang"],
  ["Tra cứu đơn hàng", "/tai-khoan/don-hang"],
  ["Hướng dẫn mua hàng", "/tin-tuc"],
  ["Hướng dẫn Pre-Order", "/danh-muc/hang-order"],
  ["Tài khoản của tôi", "/tai-khoan"],
];
const POLICY = ["Chính sách đổi trả", "Chính sách bảo mật", "Chính sách vận chuyển", "Chính sách thanh toán", "Điều khoản dịch vụ"];
const SOCIAL: [string, string][] = [
  ["f", "bg-fb"],
  ["▶", "bg-brand"],
  ["♪", "bg-ink-900"],
  ["◎", "bg-[rgb(225,48,108)]"],
  ["Z", "bg-accent"],
];

/** Footer: thông tin doanh nghiệp + địa chỉ/hotline/email, cột hỗ trợ & chính sách, đăng ký nhận ưu đãi, thanh toán, mạng xã hội. */
export function Footer({ stores }: { stores: Store[] }) {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const head = "mb-4 text-[15px] font-semibold uppercase text-ink-900";
  return (
    <footer className="mt-6 bg-white">
      <div className="mx-auto grid max-w-page gap-10 px-4 pb-8 pt-10 md:grid-cols-2 lg:grid-cols-[1.3fr_0.8fr_0.8fr_1.4fr]">
        <div className="flex flex-col gap-3 text-[13px] leading-5 text-ink-700">
          <Logo />
          <p>Website thuộc sở hữu của hộ kinh doanh LBX HOBBY – GUNDAM &amp; FIGURE STORE.</p>
          <div className="flex gap-2 text-gray-500"><MapPin size={14} className="mt-0.5 shrink-0" /> Địa chỉ</div>
          {stores.map((s, i) => (
            <p key={s.id} className="pl-6 font-medium">
              Cơ Sở {i + 1}: {s.address} - {s.phone}
            </p>
          ))}
          <div className="flex items-center gap-2 text-gray-500"><Phone size={14} /> Hotline</div>
          <a href="tel:0326186094" className="pl-6 text-brand">0326186094</a>
          <div className="flex items-center gap-2 text-gray-500"><Mail size={14} /> Email</div>
          <span className="pl-6 font-medium">cskh@lbxhobby.vn</span>
          <span className="mt-1 inline-flex w-fit items-center gap-2 rounded-full bg-accent-700 py-1.5 pl-1.5 pr-4 text-[11px] font-bold text-white">
            <BadgeCheck size={22} /> ĐÃ THÔNG BÁO BỘ CÔNG THƯƠNG
          </span>
        </div>
        <div>
          <h3 className={head}>Hỗ trợ khách hàng</h3>
          <ul className="flex flex-col gap-3 text-sm text-gray-700">
            {SUPPORT.map(([l, h]) => (
              <li key={l}><Link href={h} className="hover:text-brand">{l}</Link></li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className={head}>Chính sách</h3>
          <ul className="flex flex-col gap-3 text-sm text-gray-700">
            {POLICY.map((l) => (
              <li key={l}><Link href={l === "Chính sách đổi trả" ? "/chinh-sach-doi-tra" : "/tin-tuc"} className="hover:text-brand">{l}</Link></li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-4">
          <h3 className="text-[15px] font-semibold text-ink-900">Đăng ký nhận ưu đãi</h3>
          <p className="text-[13px] leading-5 text-gray-700">
            Bạn muốn nhận khuyến mãi đặc biệt? Đăng kí tham gia ngay cộng đồng hơn 68.000+ người theo dõi của chúng tôi để cập nhật khuyến mãi ngay lập tức.
          </p>
          {done ? (
            <p className="text-sm text-ok">Cảm ơn bạn! Ưu đãi sẽ được gửi tới {email}.</p>
          ) : (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (/^\S+@\S+\.\S+$/.test(email)) setDone(true);
              }}
            >
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email của bạn..." className="h-[42px] min-w-0 flex-1 rounded-full px-4 text-[13px] outline-none shadow-hairline" />
              <button className="h-[42px] rounded-full bg-brand px-5 text-[13px] font-semibold text-white hover:bg-brand-dark">Đăng ký</button>
            </form>
          )}
          <h3 className="mt-2 text-[13px] font-semibold uppercase text-ink-900">Phương thức thanh toán</h3>
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-xl font-black italic text-[rgb(26,31,113)]">VISA</span>
            <span className="flex"><span className="size-6 rounded-full bg-[rgb(235,0,27)]" /><span className="-ml-2.5 size-6 rounded-full bg-[rgb(247,158,27)]/90" /></span>
            <span className="rounded-md bg-[rgb(165,0,100)] px-1.5 py-0.5 text-[10px] font-bold leading-tight text-white">mo<br />mo</span>
            <span className="text-lg font-bold text-[rgb(0,104,255)]">Zalo<span className="text-[rgb(0,190,110)]">Pay</span></span>
          </div>
          <h3 className="mt-2 text-[13px] font-semibold text-ink-900">Mạng xã hội</h3>
          <div className="flex gap-3">
            {SOCIAL.map(([g, bg]) => (
              <span key={g} className="flex size-[30px] items-center justify-center rounded-tile shadow-hairline">
                <span className={`flex size-[18px] items-center justify-center rounded-full text-[9px] font-bold text-white ${bg}`}>{g}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="mx-4 border-t border-line py-6 text-center text-xs text-gray-500">© Bản quyền thuộc về LBX HOBBY</div>
    </footer>
  );
}

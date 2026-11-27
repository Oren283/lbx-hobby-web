"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Search, ShoppingBasket, User } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useShop } from "@/lib/store";

function SearchBox() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/danh-muc/tat-ca${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
      }}
      className="order-3 flex h-12 w-full items-center gap-3.5 overflow-hidden rounded-full bg-white pl-5 shadow-hairline md:order-none md:mx-8 md:h-[58px] md:flex-1 md:pl-7 lg:mx-[60px]"
    >
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Tìm theo tên sản phẩm..."
        aria-label="Tìm sản phẩm"
        className="min-w-0 flex-1 bg-transparent text-sm text-gray-700 outline-none placeholder:text-gray-400"
      />
      <button type="submit" aria-label="Tìm kiếm" className="flex w-16 items-center justify-center self-stretch rounded-r-full bg-brand text-white hover:bg-brand-dark md:w-20">
        <Search size={22} strokeWidth={1.75} />
      </button>
    </form>
  );
}

/** Header (figma node 2:12): thanh trắng 80px, logo trái, ô tìm kiếm pill, tài khoản + giỏ hàng phải. */
export function Header() {
  const { cartCount, setDrawerOpen, user } = useShop();
  const box = "relative flex size-[46px] shrink-0 items-center justify-center rounded-tile shadow-hairline text-gray-700";
  return (
    <header className="bg-white">
      <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-y-2.5 px-3 py-2.5 md:h-20 md:flex-nowrap md:px-5 md:py-0">
        <Link href="/" aria-label="Trang chủ LBX HOBBY">
          <Logo />
        </Link>
        <Suspense fallback={<div className="order-3 h-12 w-full md:order-none md:mx-8 md:flex-1" />}>
          <SearchBox />
        </Suspense>
        <div className="flex shrink-0 items-center gap-4 md:gap-11">
          <Link href={user ? "/tai-khoan" : "/dang-nhap"} className="flex items-center gap-2.5">
            <span className={box}>
              <User size={20} strokeWidth={1.6} />
            </span>
            <span className="hidden flex-col gap-1.5 whitespace-nowrap sm:flex">
              <span className="text-[13px] leading-none text-gray-500">Tài khoản</span>
              <span className="text-[15px] font-medium leading-none text-ink-800">{user ? user.name : "Đăng nhập"}</span>
            </span>
          </Link>
          <button onClick={() => setDrawerOpen(true)} className="flex items-center gap-2.5">
            <span className={box}>
              <ShoppingBasket size={20} strokeWidth={1.6} />
              <span className="absolute left-[26px] top-0.5 flex size-[18px] items-center justify-center rounded-full bg-brand text-[10px] font-semibold text-white shadow-[inset_0_0_0_1.5px_white]">
                {cartCount}
              </span>
            </span>
            <span className="hidden whitespace-nowrap text-sm text-gray-700 sm:inline">Giỏ hàng</span>
          </button>
        </div>
      </div>
    </header>
  );
}

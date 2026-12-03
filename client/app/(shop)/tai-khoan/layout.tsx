"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Heart, KeyRound, LogOut, Receipt, UserRound } from "lucide-react";
import { cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { Breadcrumb } from "@/components/ui";

const MENU = [
  ["/tai-khoan", "Thông tin tài khoản", UserRound],
  ["/tai-khoan/don-hang", "Đơn hàng của tôi", Receipt],
  ["/tai-khoan/yeu-thich", "Sản phẩm yêu thích", Heart],
  ["/tai-khoan/doi-mat-khau", "Đổi mật khẩu", KeyRound],
] as const;

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  const { user, ready, logout } = useShop();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (ready && !user) router.replace("/dang-nhap");
  }, [ready, user, router]);
  if (!ready || !user) return <div className="min-h-[50vh]" />;
  return (
    <div className="flex flex-col gap-5 px-4 pb-16 pt-5">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Tài khoản" }]} />
      <div className="flex flex-col gap-5 md:flex-row">
        <aside className="flex h-fit w-full shrink-0 flex-col rounded-lg bg-white p-3 md:w-[280px]">
          <div className="flex items-center gap-3 border-b border-line px-3 pb-4 pt-2">
            <span className="flex size-11 items-center justify-center rounded-full bg-brand text-lg font-semibold text-white">{user.name[0]}</span>
            <div className="flex min-w-0 flex-col">
              <span className="text-xs text-gray-500">Xin chào,</span>
              <span className="truncate font-medium">{user.name}</span>
            </div>
          </div>
          <nav className="flex flex-col gap-1 pt-2">
            {MENU.map(([href, label, I]) => {
              const on = href === "/tai-khoan" ? path === href : path.startsWith(href);
              return (
                <Link key={href} href={href} className={cx("flex items-center gap-3 rounded-card px-3 py-2.5 text-[15px]", on ? "bg-brand-100 font-medium text-brand" : "text-gray-700 hover:bg-page")}>
                  <I size={18} /> {label}
                </Link>
              );
            })}
            <button onClick={async () => { await logout(); router.push("/dang-nhap"); }} className="flex items-center gap-3 rounded-card px-3 py-2.5 text-left text-[15px] text-gray-700 hover:bg-page">
              <LogOut size={18} /> Đăng xuất
            </button>
          </nav>
        </aside>
        <section className="min-w-0 flex-1 rounded-lg bg-white p-5 md:p-7">{children}</section>
      </div>
    </div>
  );
}

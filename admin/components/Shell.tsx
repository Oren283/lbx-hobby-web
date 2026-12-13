"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Bell, ExternalLink, FolderTree, LayoutDashboard, LogOut, Menu, Moon, Newspaper, Package, PanelLeftClose, PanelLeftOpen, Receipt, ScrollText,
  RefreshCw, Search, ShieldCheck, Star, Store, Sun, TicketPercent, Truck, Users, Warehouse, type LucideIcon, Bot,
} from "lucide-react";
import { ROLES, type AdminPage } from "@/lib/data";
import { Logo } from "@/components/Logo";
import { cx } from "@/lib/format";
import { PAGE_PATH, pageOf, useAdmin } from "@/lib/store";
import { Btn, inputCls } from "./ui";
import { Assistant } from "./Assistant";

const NAV: [AdminPage, string, LucideIcon][] = [
  ["dashboard", "Tổng quan", LayoutDashboard],
  ["orders", "Đơn hàng", Receipt],
  ["products", "Sản phẩm", Package],
  ["categories", "Danh mục", FolderTree],
  ["inventory", "Kho hàng", Warehouse],
  ["suppliers", "Nhà cung cấp", Truck],
  ["news", "Tin tức", Newspaper],
  ["customers", "Khách hàng", Users],
  ["reviews", "Đánh giá", Star],
  ["stores", "Cửa hàng", Store],
  ["promos", "Khuyến mãi", TicketPercent],
  ["staff", "Nhân viên & phân quyền", ShieldCheck],
  ["chatbot", "Chatbot AI", Bot],
  ["audit", "Nhật ký thao tác", ScrollText],
];

const STORE_URL = process.env.NEXT_PUBLIC_STORE_URL ?? "http://localhost:3000";

function NotifBell() {
  // Server đã lọc theo quyền của vai trò (GET /admin/notifications), tải lại mỗi 60 giây và sau mỗi thao tác
  const { notifications } = useAdmin();
  const [open, setOpen] = useState(false);
  const items = notifications.map((n) => ({ k: `${n.kind}-${n.key}`, msg: n.msg, href: n.href }));
  return (
    <div className="relative">
      <Btn kind="quiet" icon={Bell} onClick={() => setOpen(!open)} title="Thông báo" />
      {items.length > 0 && <span className="pointer-events-none absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-white">{items.length}</span>}
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-40 mt-2 flex max-h-[420px] w-[340px] max-w-[90vw] flex-col overflow-y-auto rounded-lg border border-a-line bg-a-surface py-1 shadow-xl">
            <span className="px-4 py-2 text-sm font-semibold">Thông báo</span>
            {items.length === 0 && <span className="px-4 py-6 text-center text-sm text-a-muted">Không có thông báo mới.</span>}
            {items.map((n) => (
              <Link key={n.k} href={n.href} onClick={() => setOpen(false)} className="border-t border-a-line px-4 py-2.5 text-[13px] hover:bg-a-hover">
                {n.msg}
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { ready, user, can, logout, theme, toggleTheme, orders, staff, impersonate, stopImpersonating, syncing, syncError, reload } = useAdmin();
  const [impErr, setImpErr] = useState("");
  const [impBusy, setImpBusy] = useState(false);
  const switchTo = async (fn: () => Promise<string | null>) => {
    setImpBusy(true);
    const e = await fn();
    setImpBusy(false);
    setImpErr(e ?? "");
    if (!e) router.push("/");
  };
  const router = useRouter();
  const path = usePathname();
  const [side, setSide] = useState(false);
  useEffect(() => setSide(false), [path]);
  // Thu gọn sidebar thành cột icon (chỉ trên desktop), ghi nhớ cho lần mở sau
  const [mini, setMini] = useState(() => typeof window !== "undefined" && localStorage.getItem("lbx-adm-sidebar") === "mini");
  const toggleMini = () => {
    localStorage.setItem("lbx-adm-sidebar", mini ? "full" : "mini");
    setMini(!mini);
  };
  useEffect(() => {
    if (ready && !user) router.replace("/login");
  }, [ready, user, router]);
  if (!ready || !user) return null;

  const role = user.role;
  const cur = pageOf(path);
  const allowed = can(cur);
  const pending = orders.filter((o) => o.ship === "Chờ xác nhận").length;
  const imp = user.impersonatedBy;
  // Owner (không đang đăng nhập thay) chọn được nhân viên đang hoạt động khác để xem với quyền của họ
  const canImpersonate = role === "owner" && !imp;
  const others = staff.filter((s) => s.active && s.id !== user.id);

  return (
    <div className="flex min-h-screen">
      {side && <div onClick={() => setSide(false)} className="fixed inset-0 z-[39] bg-black/40 lg:hidden" />}
      <aside
        className={cx(
          "fixed inset-y-0 left-0 z-40 flex w-[248px] shrink-0 -translate-x-full flex-col border-r border-a-line bg-a-surface transition-[width,translate] lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          side && "translate-x-0",
          mini && "lg:w-[68px]",
        )}
      >
        <div className={cx("flex items-center gap-2.5 border-b border-a-line px-5 py-[18px]", mini && "lg:justify-center lg:px-0")}>
          <Link href="/" className={cx("inline-flex rounded-md bg-white px-2 py-1", mini && "lg:px-1")}><Logo textClassName={mini ? "lg:hidden" : ""} /></Link>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-3">
          {NAV.filter(([k]) => can(k)).map(([k, l, I]) => {
            const on = cur === k;
            return (
              <Link key={k} href={PAGE_PATH[k]} title={mini ? l : undefined} className={cx("relative flex shrink-0 items-center gap-3 rounded-md px-3 py-2.5 text-sm", mini && "lg:justify-center", on ? "bg-t-bad/13 font-semibold text-t-bad" : "text-a-ink hover:bg-a-hover")}>
                <I size={18} className="shrink-0" />
                <span className={cx("flex-1", mini && "lg:sr-only")}>{l}</span>
                {k === "orders" && pending > 0 && <span className={cx("min-w-5 rounded-[10px] bg-brand px-1.5 text-center text-xs font-semibold leading-5 text-white", mini && "lg:absolute lg:right-0 lg:top-0 lg:min-w-4 lg:px-1 lg:text-[10px] lg:leading-4")}>{pending}</span>}
              </Link>
            );
          })}
        </nav>
        <div className={cx("flex items-center gap-2.5 border-t border-a-line p-3", mini && "lg:flex-col")}>
          <Link href="/ho-so" title="Hồ sơ của tôi" className={cx("flex min-w-0 flex-1 items-center gap-2.5", mini && "lg:flex-none")}>
            <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-a-hover text-[13px] font-semibold">{user.name[0]}</span>
            <span className={cx("flex min-w-0 flex-col", mini && "lg:sr-only")}>
              <span className="truncate text-sm font-medium">{user.name}</span>
              <span className="text-xs text-a-muted">{ROLES[role].label}</span>
            </span>
          </Link>
          <Btn kind="quiet" icon={LogOut} title="Đăng xuất" onClick={async () => { await logout(); router.replace("/login"); }} />
        </div>
        <div className={cx("hidden border-t border-a-line px-3 py-2 lg:flex", mini ? "justify-center" : "justify-end")}>
          <Btn kind="quiet" icon={mini ? PanelLeftOpen : PanelLeftClose} onClick={toggleMini} title={mini ? "Mở rộng thanh bên" : "Thu gọn thanh bên"} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-[60px] items-center gap-2.5 border-b border-a-line bg-a-surface px-3 md:px-5">
          <span className="-ml-1 lg:hidden"><Btn kind="quiet" icon={Menu} onClick={() => setSide(true)} title="Mở menu" /></span>          <form
            className="relative hidden max-w-[420px] flex-1 sm:block"
            onSubmit={(e) => {
              e.preventDefault();
              const q = String(new FormData(e.currentTarget).get("q") ?? "").trim().toUpperCase();
              const o = orders.find((x) => x.code === q);
              if (o && can("orders")) router.push(`/don-hang/${o.code}`);
              else router.push(`/don-hang?q=${encodeURIComponent(q)}`);
            }}
          >
            <Search size={16} className="absolute left-3 top-[11px] text-a-muted" />
            <input name="q" placeholder="Tìm mã đơn (vd. WEB13531)" className={cx(inputCls, "pl-9")} />
          </form>
          <div className="ml-auto flex items-center gap-1.5">
            {canImpersonate && others.length > 0 && (
              <select
                value=""
                disabled={impBusy}
                onChange={(e) => e.target.value && switchTo(() => impersonate(e.target.value))}
                title="Đăng nhập thay một nhân viên để xem đúng những gì họ thấy (có ghi nhật ký)"
                className={cx(inputCls, "hidden h-[34px] w-auto md:block")}
              >
                <option value="">Xem: {ROLES[role].label}</option>
                {others.map((s) => <option key={s.id} value={s.id}>Xem với tư cách {s.name} · {ROLES[s.role].label}</option>)}
              </select>
            )}
            <Btn kind="quiet" icon={RefreshCw} title={syncing ? "Đang tải…" : "Tải lại dữ liệu"} onClick={reload} disabled={syncing} />
            <NotifBell />
            <Btn kind="quiet" icon={theme === "dark" ? Sun : Moon} onClick={toggleTheme} title="Đổi giao diện sáng/tối" />
            <Btn kind="quiet" icon={ExternalLink} title="Mở website" onClick={() => window.open(STORE_URL, "_blank")} />
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-[1360px] flex-col gap-5 px-3 pb-12 pt-4 md:px-7 md:pt-6">
          {imp && (
            <div role="status" className="flex flex-wrap items-center gap-3 rounded-md border border-t-warn/40 bg-t-warn/10 px-4 py-2.5 text-sm text-t-warn">
              <span className="flex-1">
                Bạn đang đăng nhập thay <b>{user.name}</b> ({ROLES[role].label}). Mọi thao tác được ghi nhật ký là “{user.name} (qua {imp.name})”.
              </span>
              <Btn disabled={impBusy} onClick={() => switchTo(stopImpersonating)}>Quay lại tài khoản {imp.name}</Btn>
            </div>
          )}
          {impErr && <div role="alert" className="rounded-md border border-t-bad/40 bg-t-bad/10 px-4 py-2.5 text-sm text-t-bad">{impErr}</div>}
          {syncError && (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-t-bad/40 bg-t-bad/10 px-4 py-2.5 text-sm text-t-bad">
              <span className="flex-1">Không tải được dữ liệu: {syncError}</span>
              <Btn icon={RefreshCw} onClick={reload} disabled={syncing}>Thử lại</Btn>
            </div>
          )}
          {allowed ? children : (
            <div className="flex flex-col items-center gap-3 py-24 text-center">
              <ShieldCheck size={40} className="text-a-muted" />
              <p className="text-lg font-semibold">Bạn không có quyền truy cập trang này</p>
              <p className="text-sm text-a-muted">Vai trò “{ROLES[role].label}” không được cấp quyền. Liên hệ chủ shop nếu cần.</p>
              <Btn kind="primary" href={PAGE_PATH[ROLES[role].pages[0]]}>Về trang được phép</Btn>
            </div>
          )}
        </main>
        <Assistant />
      </div>
    </div>
  );
}

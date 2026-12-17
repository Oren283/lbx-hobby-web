"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bell, ChevronDown, FolderTree, LayoutDashboard, LogOut, Menu, Moon, Newspaper, Package, PanelLeftClose, PanelLeftOpen, Receipt, ScrollText,
  RefreshCw, Search, ShieldCheck, Star, Store, Sun, TicketPercent, Truck, Users, Warehouse, type LucideIcon, Bot,
  Boxes, CalendarClock, CreditCard, UserRound,
} from "lucide-react";
import { ROLES, type AdminPage } from "@/lib/data";
import { Logo } from "@/components/Logo";
import { cx } from "@/lib/format";
import { PAGE_PATH, pageOf, useAdmin } from "@/lib/store";
import { Btn, inputCls } from "./ui";
import { Assistant } from "./Assistant";

type NavItem = [AdminPage, string, LucideIcon];
const HOME: NavItem = ["dashboard", "Tổng quan", LayoutDashboard];
/** Nhóm menu sidebar; bấm tiêu đề để đóng / mở nhóm (ghi nhớ trong localStorage). */
const NAV_GROUPS: { key: string; label: string; items: NavItem[] }[] = [
  { key: "sales", label: "Bán hàng", items: [["orders", "Đơn hàng", Receipt], ["payments", "Thanh toán", CreditCard], ["preorders", "Pre-order", CalendarClock]] },
  {
    key: "stock",
    label: "Sản phẩm & kho",
    items: [["products", "Sản phẩm", Package], ["categories", "Danh mục", FolderTree], ["inventory", "Kho hàng", Warehouse], ["branchStock", "Tồn chi nhánh", Boxes], ["suppliers", "Nhà cung cấp", Truck]],
  },
  { key: "marketing", label: "Marketing", items: [["customers", "Khách hàng", Users], ["reviews", "Đánh giá", Star], ["promos", "Mã giảm giá", TicketPercent], ["news", "Tin tức", Newspaper]] },
  { key: "system", label: "Hệ thống", items: [["stores", "Cửa hàng", Store], ["chatbot", "AI Assistant", Bot], ["staff", "Nhân viên & phân quyền", ShieldCheck], ["audit", "Nhật ký thao tác", ScrollText]] },
];
const CLOSED_KEY = "lbx-adm-nav-closed";


/** Ô tài khoản ở góc phải thanh trên: bấm mở menu Hồ sơ / Đăng xuất. */
function AccountMenu() {
  const { user, logout } = useAdmin();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  if (!user) return null;
  const item = "flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-a-ink hover:bg-a-hover";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Tài khoản"
        className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-a-hover"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-a-hover text-[13px] font-semibold text-a-ink">{user.name[0]}</span>
        <span className="hidden min-w-0 flex-col text-left leading-tight md:flex">
          <span className="max-w-[140px] truncate text-sm font-medium text-a-ink">{user.name}</span>
          <span className="text-xs text-a-muted">{ROLES[user.role].label}</span>
        </span>
        <ChevronDown size={16} className="text-a-muted" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+6px)] z-50 w-56 overflow-hidden rounded-[10px] border border-a-line bg-a-surface py-1 shadow-[0_12px_32px_rgba(0,0,0,0.18)]">
          <div className="border-b border-a-line px-3.5 py-2.5">
            <div className="truncate text-sm font-semibold text-a-ink">{user.name}</div>
            <div className="text-xs text-a-muted">{ROLES[user.role].label}</div>
          </div>
          <Link role="menuitem" href="/ho-so" onClick={() => setOpen(false)} className={item}><UserRound size={16} />Hồ sơ</Link>
          <button role="menuitem" type="button" onClick={async () => { setOpen(false); await logout(); router.replace("/login"); }} className={cx(item, "text-t-bad")}>
            <LogOut size={16} />Đăng xuất
          </button>
        </div>
      )}
    </div>
  );
}

/** Khóa localStorage lưu các thông báo nhân viên này đã xem (thông báo do server tính, không có trạng thái đọc). */
const seenKey = (staffId: string) => `lbx-adm-notif-seen:${staffId}`;

function NotifBell() {
  // Server đã lọc theo quyền của vai trò (GET /admin/notifications), tải lại mỗi 60 giây và sau mỗi thao tác
  const { notifications, user } = useAdmin();
  const [open, setOpen] = useState(false);
  const items = notifications.map((n) => ({ k: `${n.kind}-${n.key}`, msg: n.msg, href: n.href }));
  // Số trên chuông = thông báo chưa xem; mở chuông là đánh dấu đã xem hết, chỉ thông báo mới làm số hiện lại
  const [seen, setSeen] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!user) return;
    try {
      setSeen(new Set(JSON.parse(localStorage.getItem(seenKey(user.id)) ?? "[]") as string[]));
    } catch {
      setSeen(new Set());
    }
  }, [user]);
  const unseen = items.filter((n) => !seen.has(n.k));
  const markSeen = () => {
    if (!user) return;
    const keys = items.map((n) => n.k); // chỉ giữ khóa còn hiện, danh sách không phình mãi
    localStorage.setItem(seenKey(user.id), JSON.stringify(keys));
    setSeen(new Set(keys));
  };
  const [fresh, setFresh] = useState<Set<string>>(new Set()); // mục mới của lần mở này, tô đậm trong danh sách
  const toggle = () => {
    if (!open) {
      setFresh(new Set(unseen.map((n) => n.k)));
      markSeen();
    }
    setOpen(!open);
  };
  return (
    <div className="relative">
      <Btn kind="quiet" icon={Bell} onClick={toggle} title="Thông báo" />
      {unseen.length > 0 && <span className="pointer-events-none absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-white">{unseen.length}</span>}
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-40 mt-2 flex max-h-[420px] w-[340px] max-w-[90vw] flex-col overflow-y-auto rounded-lg border border-a-line bg-a-surface py-1 shadow-xl">
            <span className="px-4 py-2 text-sm font-semibold">Thông báo</span>
            {items.length === 0 && <span className="px-4 py-6 text-center text-sm text-a-muted">Không có thông báo mới.</span>}
            {items.map((n) => (
              <Link key={n.k} href={n.href} onClick={() => setOpen(false)} className={cx("flex items-start gap-2 border-t border-a-line px-4 py-2.5 text-[13px] hover:bg-a-hover", fresh.has(n.k) && "font-medium")}>
                <span className={cx("mt-1.5 size-1.5 shrink-0 rounded-full", fresh.has(n.k) ? "bg-brand" : "bg-transparent")} />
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
  const { ready, user, can, theme, toggleTheme, orders, syncing, syncError, reload } = useAdmin();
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
  // Nhóm đang đóng
  const [closed, setClosed] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      return new Set(JSON.parse(localStorage.getItem(CLOSED_KEY) ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  const saveClosed = (next: Set<string>) => {
    localStorage.setItem(CLOSED_KEY, JSON.stringify([...next]));
    setClosed(next);
  };
  const toggleGroup = (key: string) => {
    const next = new Set(closed);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    saveClosed(next);
  };
  // Chuyển tới trang nằm trong nhóm đang đóng (link, tìm đơn…) thì mở nhóm đó một lần; sau đó vẫn bấm đóng được
  useEffect(() => {
    const g = NAV_GROUPS.find((x) => x.items.some(([k]) => PAGE_PATH[k] === path || path.startsWith(`${PAGE_PATH[k]}/`)));
    setClosed((c) => {
      if (!g || !c.has(g.key)) return c;
      const next = new Set(c);
      next.delete(g.key);
      localStorage.setItem(CLOSED_KEY, JSON.stringify([...next]));
      return next;
    });
  }, [path]);
  useEffect(() => {
    if (ready && !user) router.replace("/login");
  }, [ready, user, router]);
  if (!ready || !user) return null;

  const role = user.role;
  const cur = pageOf(path);
  const allowed = can(cur);
  const pending = orders.filter((o) => o.ship === "Chờ xác nhận").length;
  /** Một mục menu: chấm nhỏ khi sidebar đầy đủ (như mẫu), icon khi thu gọn. `home`: luôn có icon. */
  const navLink = ([k, l, I]: NavItem, home: boolean) => {
    const on = cur === k;
    return (
      <Link key={k} href={PAGE_PATH[k]} title={mini ? l : undefined} className={cx("relative flex shrink-0 items-center gap-3 rounded-md px-3 py-2 text-sm", mini && "lg:justify-center", on ? "bg-t-bad/13 font-semibold text-t-bad" : "text-a-ink hover:bg-a-hover")}>
        {home ? (
          <I size={18} className="shrink-0" />
        ) : (
          <>
            <I size={18} className={cx("hidden shrink-0", mini && "lg:block")} />
            <span className={cx("flex w-[18px] shrink-0 justify-center", mini && "lg:hidden")}><span className={cx("size-1.5 rounded-full", on ? "bg-t-bad" : "bg-a-muted")} /></span>
          </>
        )}
        <span className={cx("flex-1", mini && "lg:sr-only")}>{l}</span>
        {k === "orders" && pending > 0 && <span className={cx("min-w-5 rounded-[10px] bg-brand px-1.5 text-center text-xs font-semibold leading-5 text-white", mini && "lg:absolute lg:right-0 lg:top-0 lg:min-w-4 lg:px-1 lg:text-[10px] lg:leading-4")}>{pending}</span>}
      </Link>
    );
  };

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
          {can(HOME[0]) && navLink(HOME, true)}
          {NAV_GROUPS.map((g) => {
            const items = g.items.filter(([k]) => can(k));
            if (!items.length) return null;
            // Bấm tiêu đề để mở / đóng; thanh bên thu gọn (icon) luôn hiện đủ
            const open = mini || !closed.has(g.key);
            return (
              <div key={g.key} className="mt-3 flex flex-col gap-0.5 first-of-type:mt-2">
                <button
                  type="button"
                  onClick={() => toggleGroup(g.key)}
                  aria-expanded={open}
                  className={cx("flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-a-muted hover:text-a-ink", mini && "lg:hidden")}
                >
                  {g.label}
                  <ChevronDown size={14} className={cx("transition-transform", !open && "-rotate-90")} />
                </button>
                {mini && <div className="mx-3 my-1 hidden border-t border-a-line lg:block" />}
                {open && items.map((it) => navLink(it, false))}
              </div>
            );
          })}
        </nav>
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
            <Btn kind="quiet" icon={RefreshCw} title={syncing ? "Đang tải…" : "Tải lại dữ liệu"} onClick={reload} disabled={syncing} />
            <NotifBell />
            <Btn kind="quiet" icon={theme === "dark" ? Sun : Moon} onClick={toggleTheme} title="Đổi giao diện sáng/tối" />
            <AccountMenu />
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-[1360px] flex-col gap-5 px-3 pb-12 pt-4 md:px-7 md:pt-6">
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

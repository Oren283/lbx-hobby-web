"use client";
/**
 * State admin (demo, localStorage). Mỗi collection có setter + mọi thay đổi ghi nhật ký thao tác.
 * Khi nối backend: thay setter bằng gọi `/api/admin/*` (docs/API.md) — server mới là nơi kiểm tra quyền.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  CATEGORIES, ORDERS, POSTS, PRODUCTS, PROMOS, REVIEWS, STAFF, STOCK_MOVES, STORES, SUPPLIERS, ROLES,
  type AdminPage, type Category, type Order, type Post, type Product, type Promo, type Review, type Staff,
  type StockMove, type Store, type Supplier,
} from "@/lib/data";
import { nowVN } from "@/lib/format";

export type AuditEntry = { id: number; t: string; by: string; action: string; target: string; detail: string };
type Setter<T> = (fn: (prev: T) => T) => void;

function usePersisted<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setValue(JSON.parse(raw));
    } catch {}
    loaded.current = true;
  }, [key]);
  useEffect(() => {
    if (loaded.current) localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue] as const;
}

type Admin = {
  ready: boolean;
  user: Staff | null;
  login: (email: string, pw: string) => string | null;
  loginAs: (s: Staff) => void;
  logout: () => void;
  can: (page: AdminPage) => boolean;
  theme: "light" | "dark";
  toggleTheme: () => void;
  audit: (action: string, target: string, detail: string) => void;
  auditLog: AuditEntry[];
  orders: Order[];
  setOrders: Setter<Order[]>;
  updateOrder: (code: string, patch: Partial<Order>, msg?: string) => void;
  products: Product[];
  setProducts: Setter<Product[]>;
  categories: Category[];
  setCategories: Setter<Category[]>;
  reviews: Review[];
  setReviews: Setter<Review[]>;
  promos: Promo[];
  setPromos: Setter<Promo[]>;
  posts: Post[];
  setPosts: Setter<Post[]>;
  stores: Store[];
  setStores: Setter<Store[]>;
  staff: Staff[];
  setStaff: Setter<Staff[]>;
  suppliers: Supplier[];
  setSuppliers: Setter<Supplier[]>;
  moves: StockMove[];
  setMoves: Setter<StockMove[]>;
  reset: () => void;
};

const Ctx = createContext<Admin | null>(null);
const OUT_STATES = ["Đang giao", "Đã giao hàng"];
export const DEMO_PASSWORD = "admin123";

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = usePersisted<Staff | null>("lbx-adm-user", null);
  const [theme, setTheme] = usePersisted<"light" | "dark">("lbx-adm-theme", "light");
  const [auditLog, setAudit] = usePersisted<AuditEntry[]>("lbx-adm-audit", []);
  const [orders, setOrders] = usePersisted("lbx-adm-orders", ORDERS);
  const [products, setProducts] = usePersisted("lbx-adm-products", PRODUCTS);
  const [categories, setCategories] = usePersisted("lbx-adm-cats", CATEGORIES);
  const [reviews, setReviews] = usePersisted("lbx-adm-reviews", REVIEWS);
  const [promos, setPromos] = usePersisted("lbx-adm-promos", PROMOS);
  const [posts, setPosts] = usePersisted("lbx-adm-posts", POSTS);
  const [stores, setStores] = usePersisted("lbx-adm-stores", STORES);
  const [staff, setStaff] = usePersisted("lbx-adm-staff", STAFF);
  const [suppliers, setSuppliers] = usePersisted("lbx-adm-sup", SUPPLIERS);
  const [moves, setMoves] = usePersisted("lbx-adm-moves", STOCK_MOVES);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const userRef = useRef(user);
  userRef.current = user;
  const audit = useCallback(
    (action: string, target: string, detail: string) =>
      setAudit((l) => [{ id: Date.now() + Math.random(), t: nowVN(), by: userRef.current?.name ?? "Hệ thống", action, target, detail }, ...l].slice(0, 500)),
    [setAudit],
  );

  /** Đổi trạng thái đơn + trừ/cộng kho theo nghiệp vụ trong HANDOFF_NEXTJS.md */
  const updateOrder = useCallback(
    (code: string, patch: Partial<Order>, msg?: string) => {
      setOrders((list) => {
        const o = list.find((x) => x.code === code);
        if (!o) return list;
        let next: Order = { ...o, ...patch };
        if (patch.ship && patch.ship !== o.ship) {
          const goOut = OUT_STATES.includes(patch.ship) && !o.stockOut;
          const back = patch.ship === "Đã hủy" && o.stockOut;
          if (goOut || back) {
            const sign = goOut ? -1 : 1;
            setProducts((ps) =>
              ps.map((p) => {
                const q = o.items.filter((x) => x.sku === p.sku).reduce((s, x) => s + x.qty, 0);
                return q ? { ...p, stock: Math.max(0, p.stock + sign * q), sold: p.sold - sign * q } : p;
              }),
            );
            setMoves((ms) => [
              ...o.items.map((x) => ({
                id: `${Date.now()}-${x.sku}`,
                slip: (goOut ? "XK" : "TH") + code.slice(-4),
                t: nowVN(),
                dir: (goOut ? "OUT" : "IN") as StockMove["dir"],
                type: goOut ? "Xuất bán" : "Khách trả hàng",
                sku: x.sku,
                qty: sign * x.qty,
                unitCost: Math.round((x.price * 0.7) / 1000) * 1000,
                note: "Đơn " + code,
                by: "Hệ thống",
              })),
              ...ms,
            ]);
            next = { ...next, stockOut: goOut };
          }
        }
        if (msg) next = { ...next, log: [...o.log, { t: nowVN(), msg, by: userRef.current?.name ?? "Hệ thống" }] };
        return list.map((x) => (x.code === code ? next : x));
      });
      if (msg) audit(patch.ship === "Đã hủy" ? "Hủy đơn" : patch.ship ? "Cập nhật vận chuyển" : patch.paid ? "Cập nhật thanh toán" : "Ghi chú đơn", "Đơn hàng", `${code} · ${msg}`);
    },
    [setOrders, setProducts, setMoves, audit],
  );

  const value = useMemo<Admin>(
    () => ({
      ready,
      user,
      login: (email, pw) => {
        const s = staff.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
        if (!s || pw !== DEMO_PASSWORD) return "Email hoặc mật khẩu không đúng.";
        if (!s.active) return "Tài khoản đã bị khóa.";
        setUser(s);
        setTimeout(() => audit("Đăng nhập", "Tài khoản", s.email));
        return null;
      },
      loginAs: (s) => setUser(s),
      logout: () => {
        audit("Đăng xuất", "Tài khoản", user?.email ?? "");
        setUser(null);
      },
      can: (page) => !!user && ROLES[user.role].pages.includes(page),
      theme,
      toggleTheme: () => setTheme((t) => (t === "dark" ? "light" : "dark")),
      audit,
      auditLog,
      orders, setOrders, updateOrder,
      products, setProducts,
      categories, setCategories,
      reviews, setReviews,
      promos, setPromos,
      posts, setPosts,
      stores, setStores,
      staff, setStaff,
      suppliers, setSuppliers,
      moves, setMoves,
      reset: () => {
        Object.keys(localStorage).filter((k) => k.startsWith("lbx-adm-") && k !== "lbx-adm-user" && k !== "lbx-adm-theme").forEach((k) => localStorage.removeItem(k));
        location.reload();
      },
    }),
    [ready, user, staff, theme, audit, auditLog, orders, updateOrder, products, categories, reviews, promos, posts, stores, suppliers, moves,
      setUser, setTheme, setOrders, setProducts, setCategories, setReviews, setPromos, setPosts, setStores, setStaff, setSuppliers, setMoves],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAdmin() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAdmin must be used inside <AdminProvider>");
  return v;
}

export const PAGE_PATH: Record<AdminPage, string> = {
  dashboard: "/", orders: "/don-hang", products: "/san-pham", categories: "/danh-muc", inventory: "/kho-hang",
  suppliers: "/nha-cung-cap", news: "/tin-tuc", customers: "/khach-hang", reviews: "/danh-gia", stores: "/cua-hang",
  promos: "/khuyen-mai", staff: "/nhan-vien", audit: "/nhat-ky", profile: "/ho-so",
};

export function pageOf(path: string): AdminPage {
  const hit = (Object.entries(PAGE_PATH) as [AdminPage, string][]).filter(([, p]) => p !== "/" && path.startsWith(p));
  return hit[0]?.[0] ?? "dashboard";
}

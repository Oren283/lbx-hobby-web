"use client";
/**
 * State phía khách (demo): giỏ hàng, tài khoản, đơn hàng, yêu thích, đánh giá.
 * Lưu localStorage. Khi có backend: thay từng action bằng lời gọi API (xem docs/API.md),
 * giữ nguyên interface của context để các component không phải sửa.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ORDERS, PRODUCTS, REVIEWS, type Order, type Product, type Review } from "@/lib/data";

export type CartLine = { sku: string; qty: number };
export type User = { name: string; email: string; phone?: string };
type Account = User & { pw: string };

const DEMO_ACCOUNT: Account = { name: "Minh Cường", email: "khach@lbxhobby.vn", phone: "0364716708", pw: "12345678" };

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

type Shop = {
  /** true sau khi đã đọc localStorage (tránh redirect sai khi hydrate) */
  ready: boolean;
  cart: CartLine[];
  cartCount: number;
  cartProducts: (CartLine & { p: Product })[];
  subtotal: number;
  addToCart: (sku: string, qty?: number, openDrawer?: boolean) => void;
  setQty: (sku: string, qty: number) => void;
  removeFromCart: (sku: string) => void;
  clearCart: () => void;
  drawerOpen: boolean;
  setDrawerOpen: (v: boolean) => void;
  stockOf: (sku: string) => number;
  user: User | null;
  login: (email: string, pw: string) => string | null;
  register: (u: Account) => string | null;
  logout: () => void;
  orders: Order[];
  findOrder: (code: string) => Order | undefined;
  placeOrder: (o: Order) => void;
  cancelOrder: (code: string, reason: string) => void;
  wishlist: string[];
  toggleWish: (sku: string) => void;
  reviews: Review[];
  addReview: (r: Omit<Review, "id" | "status" | "reply">) => void;
};

const Ctx = createContext<Shop | null>(null);

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = usePersisted<CartLine[]>("lbx-cart", []);
  const [user, setUser] = usePersisted<User | null>("lbx-user", null);
  const [accounts, setAccounts] = usePersisted<Account[]>("lbx-accounts", [DEMO_ACCOUNT]);
  const [placed, setPlaced] = usePersisted<Order[]>("lbx-orders", []);
  const [wishlist, setWishlist] = usePersisted<string[]>("lbx-wish", []);
  const [myReviews, setMyReviews] = usePersisted<Review[]>("lbx-reviews", []);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  const allOrders = useMemo(() => {
    const codes = new Set(placed.map((o) => o.code));
    return [...placed, ...ORDERS.filter((o) => !codes.has(o.code))];
  }, [placed]);

  const stockOf = useCallback(
    (sku: string) => {
      const p = PRODUCTS.find((x) => x.sku === sku);
      if (!p) return 0;
      const sold = placed.filter((o) => o.ship !== "Đã hủy").flatMap((o) => o.items).filter((x) => x.sku === sku).reduce((s, x) => s + x.qty, 0);
      return Math.max(0, p.stock - sold);
    },
    [placed],
  );

  const value: Shop = useMemo(() => {
    const cartProducts = cart
      .map((l) => ({ ...l, p: PRODUCTS.find((x) => x.sku === l.sku)! }))
      .filter((l) => l.p);
    return {
      ready,
      cart,
      cartCount: cart.reduce((s, l) => s + l.qty, 0),
      cartProducts,
      subtotal: cartProducts.reduce((s, l) => s + l.p.price * l.qty, 0),
      addToCart: (sku, qty = 1, open = true) => {
        const max = stockOf(sku);
        if (!max) return;
        setCart((list) => {
          const cur = list.find((l) => l.sku === sku);
          if (!cur) return [...list, { sku, qty: Math.min(qty, max) }];
          return list.map((l) => (l.sku === sku ? { ...l, qty: Math.min(max, l.qty + qty) } : l));
        });
        if (open) setDrawerOpen(true);
      },
      setQty: (sku, qty) => setCart((list) => list.map((l) => (l.sku === sku ? { ...l, qty: Math.max(1, Math.min(qty, stockOf(sku) || 1)) } : l))),
      removeFromCart: (sku) => setCart((list) => list.filter((l) => l.sku !== sku)),
      clearCart: () => setCart([]),
      drawerOpen,
      setDrawerOpen,
      stockOf,
      user,
      login: (email, pw) => {
        const a = accounts.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
        if (!a || a.pw !== pw) return "Email hoặc mật khẩu không đúng.";
        setUser({ name: a.name, email: a.email, phone: a.phone });
        return null;
      },
      register: (u) => {
        if (accounts.some((x) => x.email.toLowerCase() === u.email.toLowerCase())) return "Email đã được đăng ký.";
        setAccounts((l) => [...l, u]);
        setUser({ name: u.name, email: u.email, phone: u.phone });
        return null;
      },
      logout: () => setUser(null),
      orders: user ? allOrders.filter((o) => o.customer.email === user.email) : [],
      findOrder: (code) => allOrders.find((o) => o.code === code),
      placeOrder: (o) => setPlaced((l) => [o, ...l]),
      cancelOrder: (code, reason) =>
        setPlaced((l) => {
          const o = allOrders.find((x) => x.code === code);
          if (!o) return l;
          const next: Order = { ...o, ship: "Đã hủy", log: [...o.log, { t: new Date().toLocaleString("vi-VN"), msg: `Khách hủy đơn: ${reason}`, by: "Khách hàng" }] };
          return [next, ...l.filter((x) => x.code !== code)];
        }),
      wishlist,
      toggleWish: (sku) => setWishlist((w) => (w.includes(sku) ? w.filter((x) => x !== sku) : [...w, sku])),
      reviews: [...myReviews, ...REVIEWS],
      addReview: (r) => setMyReviews((l) => [{ ...r, id: Date.now(), status: "Chờ duyệt", reply: "" }, ...l]),
    };
  }, [ready, cart, drawerOpen, stockOf, user, accounts, allOrders, wishlist, myReviews, setCart, setUser, setAccounts, setPlaced, setWishlist, setMyReviews]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShop() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useShop must be used inside <ShopProvider>");
  return v;
}

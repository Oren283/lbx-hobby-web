"use client";
/**
 * State phía khách.
 * - NỐI BACKEND (lib/remote.ts): đăng nhập/đăng ký/phiên (cookie lbx_rt), đơn của tôi, đặt hàng, hủy đơn, yêu thích, giá + tồn của giỏ.
 * - Ở TRÌNH DUYỆT: giỏ hàng (`lbx-cart`, server chỉ kiểm tra lúc báo giá/đặt hàng), yêu thích khi chưa đăng nhập (`lbx-wish`),
 *   accessKey của đơn khách vãng lai (`lbx-order-keys`) và khóa tra cứu (POST /orders/lookup).
 * - Đánh giá: Gallery gọi thẳng lib/remote.ts (không giữ trong store).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Order, Product, ReturnInfo, VietQR } from "@/lib/data";
import { ApiError, refreshSession, setAccessToken } from "@/lib/api";
import * as remote from "@/lib/remote";
import type { ApiUser } from "@/lib/mappers";

export type CartLine = { sku: string; qty: number };
export type User = { id: string; name: string; email: string; phone?: string };
type Result = string | null;
export type PlaceResult = { error: Result; fields?: Record<string, string>; placed?: remote.PlacedOrder };

function usePersisted<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  // `loaded` là state (không phải ref): chỉ ghi sau khi đã đọc xong. Dùng ref thì effect ghi chạy ngay sau effect đọc
  // và (nhất là khi StrictMode chạy effect 2 lần) ghi đè giá trị ban đầu lên dữ liệu đã lưu.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setValue(JSON.parse(raw));
    } catch {}
    setLoaded(true);
  }, [key]);
  useEffect(() => {
    if (loaded) localStorage.setItem(key, JSON.stringify(value));
  }, [key, value, loaded]);
  return [value, setValue] as const;
}

type Shop = {
  /** true sau khi đã thử khôi phục phiên và đọc localStorage (tránh redirect sai khi hydrate) */
  ready: boolean;
  /** Đăng nhập ở tab khác sau khi tab này đã mở: khôi phục phiên từ cookie. */
  syncSession: () => Promise<void>;
  cart: CartLine[];
  cartCount: number;
  cartProducts: (CartLine & { p: Product })[];
  subtotal: number;
  /** `p`: sản phẩm đang xem (có sẵn giá + số lượng có thể bán) để không phải gọi API lại. */
  addToCart: (sku: string, qty?: number, openDrawer?: boolean, p?: Product) => void;
  setQty: (sku: string, qty: number) => void;
  removeFromCart: (sku: string) => void;
  clearCart: () => void;
  /** Mã khách đã chọn, trang thanh toán tự áp dụng. "" = chưa chọn. */
  promoCode: string;
  setPromoCode: (code: string) => void;
  drawerOpen: boolean;
  setDrawerOpen: (v: boolean) => void;
  /** Số lượng có thể bán mới nhất đã biết; `fallback` khi chưa tải (vd. giá trị server-render). */
  stockOf: (sku: string, fallback?: number) => number;
  /** Tải lại giá + số lượng có thể bán (trang sản phẩm gọi khi mở để không dùng số liệu cache 60 giây). */
  refreshStock: (skus: string[]) => Promise<void>;
  user: User | null;
  login: (email: string, pw: string) => Promise<Result>;
  register: (u: { name: string; email: string; phone?: string; pw: string }) => Promise<Result>;
  /** Đăng nhập / đăng ký bằng Google (idToken lấy từ lib/firebase.ts). */
  loginWithGoogle: (idToken: string) => Promise<Result>;
  logout: () => Promise<void>;
  /** Quên mật khẩu: gửi mã qua email → { error, resendAfter (giây) }. */
  requestPasswordReset: (email: string) => Promise<{ error: Result; resendAfter: number; expiresIn: number }>;
  /** Xác thực mã trong email → { error, resetToken }. */
  verifyResetCode: (email: string, code: string) => Promise<{ error: Result; resetToken?: string }>;
  /** Đặt mật khẩu mới bằng phiếu từ verifyResetCode, thành công thì đăng nhập luôn. */
  resetPassword: (email: string, resetToken: string, pw: string) => Promise<Result>;
  /** Tài khoản đã có mật khẩu chưa (tài khoản Google có thể chưa có). null = không tải được. */
  hasPassword: () => Promise<boolean | null>;
  /** Đổi mật khẩu (hoặc đặt lần đầu khi current = ""). Các thiết bị khác bị đăng xuất. */
  changePassword: (current: string, next: string) => Promise<Result>;
  orders: Order[];
  findOrder: (code: string) => Order | undefined;
  /** accessKey của đơn khách vãng lai đặt trên trình duyệt này (5 đơn mới nhất), cho LBX Bot. */
  guestOrderKeys: () => { code: string; key: string }[];
  /** Đơn bất kỳ người xem được: của tài khoản, hoặc đơn khách vãng lai đặt trên trình duyệt này (accessKey). */
  getOrder: (code: string) => Promise<{ order: Order; vietqr?: VietQR } | null>;
  placeOrder: (input: remote.OrderInput) => Promise<PlaceResult>;
  /** URL VNPay mới cho đơn VNPay chưa thanh toán (thanh toán lại). */
  payVnpay: (code: string) => Promise<{ error: Result; url?: string }>;
  /** Gửi query VNPay trả về cho server xác minh → kết quả thanh toán. */
  confirmVnpay: (query: Record<string, string>) => Promise<{ error: Result; paid?: boolean; message?: string }>;
  cancelOrder: (code: string, reason: string) => Promise<Result>;
  /** Khách vãng lai tra cứu đơn bằng mã đơn + SĐT/email (POST /orders/lookup). Khóa tra cứu lưu như accessKey. */
  lookupOrder: (code: string, contact: string) => Promise<{ error: Result; order?: Order }>;
  /** Lưu khóa tra cứu LBX Bot trả về sau khi mã đơn + SĐT / email khớp trong chat. */
  rememberOrderKeys: (keys: { code: string; key: string }[]) => void;
  /** Điều kiện + các yêu cầu đổi trả của đơn (GET /orders/:code/returns). null = không tải được. */
  orderReturns: (code: string) => Promise<ReturnInfo | null>;
  /** Gửi yêu cầu đổi trả (POST /orders/:code/returns). */
  requestReturn: (code: string, input: remote.ReturnInput) => Promise<Result>;
  wishlist: string[];
  wishProducts: Product[];
  toggleWish: (sku: string) => void;
};

const Ctx = createContext<Shop | null>(null);
const toUser = (u: ApiUser): User => ({ id: u.id, name: u.name, email: u.email, phone: u.phone });
/** Khóa localStorage của bản demo cũ, nay đã chuyển lên server. */
const STALE_KEYS = ["lbx-user", "lbx-accounts", "lbx-orders", "lbx-reviews"];
const NETWORK = "Không kết nối được máy chủ, vui lòng thử lại.";

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = usePersisted<CartLine[]>("lbx-cart", []);
  const [guestWish, setGuestWish] = usePersisted<string[]>("lbx-wish", []);
  const [orderKeys, setOrderKeys] = usePersisted<Record<string, string>>("lbx-order-keys", {});
  const [promoCode, setPromoCode] = usePersisted<string>("lbx-promo", "");
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [info, setInfo] = useState<Record<string, Product>>({});
  const [orders, setOrders] = useState<Order[]>([]);
  const [wishProducts, setWishProducts] = useState<Product[]>([]);
  const [userWish, setUserWish] = useState<string[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const fail = useCallback((e: unknown): string => {
    if (e instanceof ApiError) {
      if (e.code === "UNAUTHENTICATED" || e.code === "TOKEN_EXPIRED") {
        setAccessToken(null);
        setUser(null);
      }
      return e.message;
    }
    return NETWORK;
  }, []);

  // Khởi động: dọn khóa demo cũ, khôi phục phiên từ cookie (API.md §3 bước 4).
  useEffect(() => {
    STALE_KEYS.forEach((k) => localStorage.removeItem(k));
    refreshSession<ApiUser>().then((r) => {
      if (r) setUser(toUser(r.user));
      setReady(true);
    });
  }, []);

  /* ───── Giỏ hàng: giá + tồn lấy từ server ───── */

  const remember = useCallback((ps: Product[]) => setInfo((m) => ({ ...m, ...Object.fromEntries(ps.map((p) => [p.sku, p])) })), []);
  const refreshStock = useCallback(
    async (skus: string[]) => {
      try {
        remember(await remote.productsBySku(skus));
      } catch {
        /* mất mạng: giữ số liệu cũ, checkout sẽ báo lỗi khi báo giá */
      }
    },
    [remember],
  );
  const cartKey = cart.map((l) => l.sku).sort().join(",");
  useEffect(() => {
    if (cartKey) refreshStock(cartKey.split(","));
  }, [cartKey, refreshStock]);

  const stockOf = useCallback((sku: string, fallback = 0) => info[sku]?.available ?? fallback, [info]);

  /* ───── Dữ liệu theo tài khoản ───── */

  const loadOrders = useCallback(async () => {
    try {
      setOrders(await remote.myOrders());
    } catch (e) {
      fail(e);
    }
  }, [fail]);
  const loadWish = useCallback(async () => {
    try {
      const ps = await remote.myWishlist();
      setWishProducts(ps);
      setUserWish(ps.map((p) => p.sku));
      remember(ps);
    } catch (e) {
      fail(e);
    }
  }, [fail, remember]);

  useEffect(() => {
    if (!user) {
      setOrders([]);
      setUserWish([]);
      setWishProducts([]);
      return;
    }
    loadOrders();
    // Gộp yêu thích lưu lúc chưa đăng nhập lên tài khoản rồi xóa bản cục bộ (API.md §6.6)
    const local = guestWish;
    (async () => {
      if (local.length) {
        await Promise.allSettled(local.map((sku) => remote.addWish(sku)));
        setGuestWish([]);
      }
      await loadWish();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // useCallback: trang gọi trong useEffect nên cần tham chiếu ổn định. Đọc key qua ref để không đổi mỗi khi đặt đơn.
  const orderKeysRef = useRef(orderKeys);
  orderKeysRef.current = orderKeys;
  const getOrder = useCallback(async (code: string) => {
    try {
      return await remote.viewOrder(code, orderKeysRef.current[code]);
    } catch (e) {
      if (e instanceof ApiError && e.code === "NOT_FOUND") return null;
      throw e;
    }
  }, []);

  /* ───── Context value ───── */

  /** Lỗi validate từng ô (details.fields) → câu của ô đầu tiên; còn lại như fail(). */
  const fieldOrFail = useCallback(
    (e: unknown): string => {
      if (e instanceof ApiError && e.details && typeof e.details === "object" && "fields" in e.details) {
        const first = Object.values((e.details as { fields: Record<string, string> }).fields)[0];
        if (first) return first;
      }
      return fail(e);
    },
    [fail],
  );

  // useCallback: trang Đổi mật khẩu gọi trong useEffect, cần tham chiếu ổn định
  const hasPassword = useCallback(async () => {
    try {
      return (await remote.me()).hasPassword;
    } catch {
      return null;
    }
  }, []);

  const value: Shop = useMemo(() => {
    const cartProducts = cart.filter((l) => info[l.sku]).map((l) => ({ ...l, p: info[l.sku] }));
    const startSession = (r: { accessToken: string; user: ApiUser }) => {
      setAccessToken(r.accessToken);
      setUser(toUser(r.user));
    };
    return {
      ready,
      syncSession: async () => {
        const r = await refreshSession<ApiUser>();
        if (r) setUser(toUser(r.user));
      },
      cart,
      cartCount: cart.reduce((s, l) => s + l.qty, 0),
      cartProducts,
      subtotal: cartProducts.reduce((s, l) => s + l.p.price * l.qty, 0),
      addToCart: (sku, qty = 1, open = true, p) => {
        if (p) remember([p]);
        const max = p?.available ?? info[sku]?.available ?? 0;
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
      promoCode,
      setPromoCode,
      drawerOpen,
      setDrawerOpen,
      stockOf,
      refreshStock,
      user,
      login: async (email, pw) => {
        try {
          startSession(await remote.login(email.trim(), pw));
          return null;
        } catch (e) {
          return fail(e);
        }
      },
      loginWithGoogle: async (idToken) => {
        try {
          startSession(await remote.loginGoogle(idToken));
          return null;
        } catch (e) {
          return fail(e);
        }
      },
      register: async (u) => {
        try {
          startSession(await remote.register({ name: u.name, email: u.email, phone: u.phone || undefined, password: u.pw }));
          return null;
        } catch (e) {
          // Lỗi từng ô (details.fields): hiện ô đầu tiên vì form đăng ký chỉ có một dòng thông báo
          if (e instanceof ApiError && e.code === "VALIDATION_ERROR") {
            const fields = (e.details as { fields?: Record<string, string> } | undefined)?.fields;
            if (fields) return Object.values(fields)[0];
          }
          return fail(e);
        }
      },
      hasPassword,
      requestPasswordReset: async (email) => {
        try {
          const r = await remote.forgotPassword(email.trim());
          return { error: null, resendAfter: r.resendAfterSeconds, expiresIn: r.expiresInMinutes };
        } catch (e) {
          return { error: fieldOrFail(e), resendAfter: 0, expiresIn: 0 };
        }
      },
      verifyResetCode: async (email, code) => {
        try {
          return { error: null, resetToken: (await remote.verifyResetCode(email.trim(), code.trim())).resetToken };
        } catch (e) {
          return { error: fieldOrFail(e) };
        }
      },
      resetPassword: async (email, resetToken, pw) => {
        try {
          startSession(await remote.resetPassword({ email: email.trim(), resetToken, newPassword: pw }));
          return null;
        } catch (e) {
          return fieldOrFail(e);
        }
      },
      changePassword: async (current, next) => {
        try {
          await remote.changePassword(current, next);
          return null;
        } catch (e) {
          if (e instanceof ApiError && e.code === "VALIDATION_ERROR") {
            const fields = (e.details as { fields?: Record<string, string> } | undefined)?.fields;
            if (fields) return Object.values(fields)[0];
          }
          return fail(e);
        }
      },
      logout: async () => {
        await remote.logout().catch(() => {});
        setAccessToken(null);
        setUser(null);
      },
      orders,
      guestOrderKeys: () => Object.entries(orderKeysRef.current).slice(-5).map(([code, key]) => ({ code, key })),
      findOrder: (code) => orders.find((o) => o.code === code),
      getOrder,
      placeOrder: async (input) => {
        try {
          const placed = await remote.placeOrder(input);
          // Ghi localStorage ngay (không chờ effect của usePersisted): đơn VNPay chuyển khỏi trang tức thì, key phải còn khi VNPay trả khách về
          const keys = { ...orderKeysRef.current, [placed.order.code]: placed.accessKey };
          orderKeysRef.current = keys;
          try {
            localStorage.setItem("lbx-order-keys", JSON.stringify(keys));
          } catch {}
          setOrderKeys(keys);
          if (user) loadOrders();
          return { error: null, placed };
        } catch (e) {
          // Giá / tồn đổi: làm mới giỏ để khách thấy số liệu đúng
          if (e instanceof ApiError && (e.code === "PRICE_CHANGED" || e.code === "OUT_OF_STOCK")) refreshStock(cart.map((l) => l.sku));
          const fields = e instanceof ApiError ? (e.details as { fields?: Record<string, string> } | undefined)?.fields : undefined;
          return { error: fail(e), fields };
        }
      },
      payVnpay: async (code) => {
        try {
          return { error: null, url: (await remote.vnpayPayUrl(code, orderKeysRef.current[code])).payUrl };
        } catch (e) {
          return { error: fail(e) };
        }
      },
      confirmVnpay: async (query) => {
        try {
          const r = await remote.vnpayReturn(query);
          if (user) loadOrders();
          return { error: null, paid: r.paid, message: r.message };
        } catch (e) {
          return { error: fail(e) };
        }
      },
      rememberOrderKeys: (list) => {
        if (!list.length) return;
        const keys = { ...orderKeysRef.current, ...Object.fromEntries(list.map((x) => [x.code, x.key])) };
        orderKeysRef.current = keys;
        setOrderKeys(keys);
      },
      lookupOrder: async (code, contact) => {
        try {
          const r = await remote.lookupOrder(code, contact);
          const keys = { ...orderKeysRef.current, [r.order.code]: r.key };
          orderKeysRef.current = keys;
          setOrderKeys(keys);
          return { error: null, order: r.order };
        } catch (e) {
          return { error: fieldOrFail(e) };
        }
      },
      orderReturns: async (code) => {
        try {
          return await remote.orderReturns(code, orderKeysRef.current[code]);
        } catch {
          return null;
        }
      },
      requestReturn: async (code, input) => {
        try {
          await remote.requestReturn(code, input, orderKeysRef.current[code]);
          if (user) loadOrders();
          return null;
        } catch (e) {
          return fieldOrFail(e);
        }
      },
      cancelOrder: async (code, reason) => {
        try {
          const o = await remote.cancelMyOrder(code, reason);
          setOrders((l) => l.map((x) => (x.code === code ? o : x)));
          return null;
        } catch (e) {
          return fail(e);
        }
      },
      wishlist: user ? userWish : guestWish,
      wishProducts,
      toggleWish: (sku) => {
        if (!user) {
          setGuestWish((w) => (w.includes(sku) ? w.filter((x) => x !== sku) : [...w, sku]));
          return;
        }
        const liked = userWish.includes(sku);
        // Cập nhật lạc quan, lỗi thì tải lại từ server
        setUserWish((w) => (liked ? w.filter((x) => x !== sku) : [...w, sku]));
        if (liked) setWishProducts((ps) => ps.filter((p) => p.sku !== sku));
        (liked ? remote.removeWish(sku) : remote.addWish(sku)).then(loadWish, (e) => {
          fail(e);
          loadWish();
        });
      },
    };
  }, [ready, cart, info, drawerOpen, stockOf, refreshStock, remember, hasPassword, fieldOrFail, user, orders, getOrder, userWish, guestWish, wishProducts,
    fail, loadOrders, loadWish, setCart, setGuestWish, setOrderKeys]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShop() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useShop must be used inside <ShopProvider>");
  return v;
}

"use client";
/**
 * State admin. MỌI dữ liệu lấy từ backend qua lib/remote.ts → /admin/*; localStorage chỉ giữ giao diện sáng/tối,
 * sidebar thu gọn và thông báo đã xem (Shell.tsx).
 * Server kiểm tra quyền và tự ghi nhật ký (API.md §8.8); trang gọi các action async bên dưới,
 * mỗi action trả về null (thành công) hoặc thông báo lỗi tiếng Việt để hiện ngay cạnh nút.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  ROLES,
  type AdminPage, type Branch, type Category, type CustomerRow, type Dashboard, type Notice, type Order, type PayStatus, type Post, type Product, type ProductStatus, type Promo,
  type Review, type ShipStatus, type Staff, type StockMove, type Store, type Supplier,
} from "@/lib/data";
import { ApiError, refreshSession, setAccessToken } from "@/lib/api";
import * as remote from "@/lib/remote";

export type AuditEntry = { id: string; ts: number; t: string; by: string; action: string; target: string; detail: string };
/** Kết quả action: null = thành công, chuỗi = thông báo lỗi tiếng Việt để hiện ngay cạnh nút. */
type Result = string | null;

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
  login: (email: string, pw: string) => Promise<Result>;
  logout: () => Promise<void>;
  updateProfile: (f: { name: string; phone: string }) => Promise<Result>;
  can: (page: AdminPage) => boolean;
  theme: "light" | "dark";
  toggleTheme: () => void;

  /** Đang tải dữ liệu từ server / lỗi tải gần nhất (Shell hiển thị). */
  syncing: boolean;
  syncError: string | null;
  reload: () => Promise<void>;

  auditLog: AuditEntry[];
  refreshAuditLog: () => Promise<Result>;
  /** Tải lại danh sách khách (trang Khách hàng gọi khi mở để thấy khách vừa đăng ký trên website). */
  refreshCustomers: () => Promise<Result>;
  myActivity: AuditEntry[];
  refreshMyActivity: () => Promise<Result>;

  dashboard: Dashboard | null;
  refreshDashboard: (date?: string) => Promise<Result>;
  notifications: Notice[];
  customers: CustomerRow[];
  /** Gọi API quản trị chatbot (§7.17); lỗi trả về trong `error` (tiếng Việt). */
  chatbotCall: <T,>(fn: (api: typeof remote.chatbot) => Promise<T>) => Promise<{ error: Result; data?: T }>;
  /**
   * Thanh toán (§7.18), đặt trước (§7.19), tồn theo chi nhánh (§7.20): dữ liệu riêng của trang, gọi qua đây.
   * `reload`: collection dùng chung cần tải lại sau khi ghi thành công (vd. đơn hàng, sản phẩm, thẻ kho).
   */
  paymentsCall: <T,>(fn: (api: typeof remote.payments) => Promise<T>, reload?: Remote[]) => Promise<{ error: Result; data?: T }>;
  preordersCall: <T,>(fn: (api: typeof remote.preorders) => Promise<T>, reload?: Remote[]) => Promise<{ error: Result; data?: T }>;
  branchCall: <T,>(fn: (api: typeof remote.branchStock) => Promise<T>, reload?: Remote[]) => Promise<{ error: Result; data?: T }>;
  /** Đổi trả của đơn (§7.4, §8.23), card "Đổi trả" ở trang chi tiết đơn. */
  returnsCall: <T,>(fn: (api: typeof remote.returns) => Promise<T>, reload?: Remote[]) => Promise<{ error: Result; data?: T }>;
  /** Chi nhánh (= cửa hàng) để chọn kho; cả vai trò không có quyền trang Cửa hàng cũng đọc được. */
  branches: Branch[];
  getCustomer: (key: string) => Promise<{ error: Result; customer?: CustomerRow & { recentOrders: Order[] } }>;

  orders: Order[];
  /** Mở cửa sổ in hóa đơn do server tạo. Gọi trực tiếp trong onClick (cửa sổ phải mở trước khi chờ mạng để không bị chặn popup). */
  printInvoice: (code: string) => Promise<Result>;
  /** Hỏi trợ lý AI; lỗi trả về trong `error` (tiếng Việt). */
  askAssistant: (messages: remote.ChatMsg[]) => Promise<remote.AssistantReply | { error: string }>;
  setOrderStatus: (code: string, ship: ShipStatus, extra?: { carrier?: string; track?: string }) => Promise<Result>;
  setOrderPayment: (code: string, paid: PayStatus) => Promise<Result>;
  cancelOrder: (code: string, reason?: string) => Promise<Result>;
  addOrderNote: (code: string, note: string) => Promise<Result>;
  exportOrders: (f: { ship?: ShipStatus; paid?: PayStatus; q?: string }) => Promise<Result>;

  products: Product[];
  saveProduct: (input: remote.ProductInput, origSku: string | null) => Promise<Result>;
  /** Tải ảnh lên server, trả URL (chưa gắn vào sản phẩm cho tới khi bấm Lưu). */
  uploadImage: (file: File) => Promise<{ error: Result; url?: string }>;
  setProductStatus: (skus: string[], status: ProductStatus) => Promise<Result>;
  deleteProducts: (skus: string[]) => Promise<{ error: Result; discontinued: string[] }>;

  categories: Category[];
  saveCategory: (input: remote.CategoryInput, id: string | null) => Promise<Result>;
  toggleCategory: (c: Category, key: "visible" | "showInMenu" | "showOnHome") => Promise<Result>;
  deleteCategory: (id: string) => Promise<Result>;

  suppliers: Supplier[];
  saveSupplier: (s: remote.SupplierInput, id: string | null) => Promise<Result>;
  deleteSupplier: (id: string) => Promise<{ error: Result; result?: "deleted" | "deactivated" }>;

  moves: StockMove[];
  importStock: (body: { supplierId: string; storeId?: string; lines: { sku: string; qty: number; unitCost: number }[] }) => Promise<{ error: Result; slip?: string }>;
  stocktake: (body: { sku: string; actual: number; note?: string; storeId?: string }) => Promise<{ error: Result; slip?: string | null }>;

  reviews: Review[];
  refreshReviews: () => Promise<Result>;
  updateReview: (id: string, patch: { status?: Review["status"]; reply?: string }) => Promise<Result>;

  posts: Post[];
  savePost: (input: remote.PostInput, origSlug: string | null) => Promise<Result>;
  deletePost: (slug: string) => Promise<Result>;

  stores: Store[];
  saveStore: (s: remote.StoreInput, id: string | null) => Promise<Result>;
  deleteStore: (id: string) => Promise<Result>;

  promos: Promo[];
  savePromo: (p: remote.PromoInput, isNew: boolean) => Promise<Result>;
  deletePromo: (code: string) => Promise<{ error: Result; result?: "deleted" | "paused" }>;

  staff: Staff[];
  saveStaff: (s: Omit<Staff, "id"> & { password?: string }, id: string | null) => Promise<Result>;
  resetStaffPassword: (id: string, password: string) => Promise<Result>;
};

const Ctx = createContext<Admin | null>(null);
const SESSION_LOST = ["UNAUTHENTICATED", "TOKEN_EXPIRED", "ACCOUNT_DISABLED"];
/** Khóa localStorage của bản demo cũ, nay dữ liệu lấy từ server. */
const STALE_KEYS = [
  "lbx-adm-user", "lbx-adm-orders", "lbx-adm-products", "lbx-adm-cats", "lbx-adm-sup", "lbx-adm-moves",
  "lbx-adm-audit", "lbx-adm-reviews", "lbx-adm-promos", "lbx-adm-posts", "lbx-adm-stores", "lbx-adm-staff",
];

export type Remote =
  | "orders" | "products" | "categories" | "suppliers" | "moves" | "reviews" | "posts" | "stores" | "promos" | "staff"
  | "customers" | "dashboard" | "notifications" | "branches";
/** Collection nào cần tải, theo quyền của vai trò (server trả 403 nếu tải sai quyền). */
const NEEDS: Record<Remote, AdminPage[]> = {
  orders: ["orders"],
  products: ["products", "inventory"],
  categories: ["categories", "products"],
  suppliers: ["suppliers", "inventory"],
  moves: ["inventory"],
  reviews: ["reviews"],
  posts: ["news"],
  stores: ["stores"],
  promos: ["promos"],
  staff: ["staff"],
  customers: ["customers"],
  dashboard: ["dashboard"],
  notifications: ["profile"], // mọi vai trò; server tự lọc theo quyền
  branches: ["inventory", "branchStock", "preorders"],
};
/** Số liệu tổng hợp thay đổi theo hầu hết thao tác ghi → tải lại sau mỗi lần ghi thành công. */
const DERIVED: Remote[] = ["dashboard", "notifications", "customers"];
const ALL = Object.keys(NEEDS) as Remote[];

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<Staff | null>(null);
  const [theme, setTheme] = usePersisted<"light" | "dark">("lbx-adm-theme", "light");

  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [moves, setMoves] = useState<StockMove[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [notifications, setNotifications] = useState<Notice[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [myActivity, setMyActivity] = useState<AuditEntry[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const can = useCallback((page: AdminPage) => !!user && ROLES[user.role].pages.includes(page), [user]);
  const canRef = useRef(can);
  canRef.current = can;

  /** Lỗi → thông báo. Mất phiên → đăng xuất để Shell đưa về /login. */
  const fail = useCallback((e: unknown): string => {
    if (e instanceof ApiError) {
      if (SESSION_LOST.includes(e.code)) {
        setAccessToken(null);
        setUser(null);
      }
      // Lỗi từng ô (details.fields, API.md §5): hiện lý do cụ thể thay cho "Dữ liệu không hợp lệ." chung chung
      const fields = (e.details as { fields?: Record<string, string> } | undefined)?.fields;
      const reasons = fields ? [...new Set(Object.values(fields))] : [];
      return reasons.length ? `${e.message} ${reasons.join(" ")}` : e.message;
    }
    return "Không kết nối được máy chủ. Kiểm tra server (cổng 4000) đang chạy.";
  }, []);

  const run = useCallback(
    async (fn: () => Promise<unknown>): Promise<Result> => {
      try {
        await fn();
        return null;
      } catch (e) {
        return fail(e);
      }
    },
    [fail],
  );

  /* ───── Tải dữ liệu ───── */

  const loaders: Record<Remote, () => Promise<void>> = useMemo(
    () => ({
      orders: async () => setOrders(await remote.loadOrders()),
      products: async () => setProducts(await remote.loadProducts()),
      categories: async () => setCategories(await remote.loadCategories()),
      suppliers: async () => setSuppliers(await remote.loadSuppliers()),
      moves: async () => setMoves(await remote.loadMoves()),
      reviews: async () => setReviews(await remote.loadReviews()),
      posts: async () => setPosts(await remote.loadPosts()),
      stores: async () => setStores(await remote.loadStores()),
      promos: async () => setPromos(await remote.loadPromos()),
      staff: async () => setStaff(await remote.loadStaff()),
      customers: async () => setCustomers(await remote.loadCustomers()),
      dashboard: async () => setDashboard(await remote.loadDashboard()),
      notifications: async () => setNotifications(await remote.loadNotifications()),
      branches: async () => setBranches(await remote.loadBranches()),
    }),
    [],
  );

  /** Tải lại các collection được chỉ định mà vai trò hiện tại có quyền. */
  const reloadSome = useCallback(
    async (keys: Remote[]) => {
      const allowed = keys.filter((k) => NEEDS[k].some((p) => canRef.current(p)));
      await Promise.all(allowed.map((k) => loaders[k]()));
    },
    [loaders],
  );

  const reload = useCallback(async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      await reloadSome(ALL);
    } catch (e) {
      setSyncError(fail(e));
    } finally {
      setSyncing(false);
    }
  }, [reloadSome, fail]);

  // Khởi động: khôi phục phiên từ cookie refresh (API.md §3 bước 4), dọn khóa demo cũ.
  useEffect(() => {
    STALE_KEYS.forEach((k) => localStorage.removeItem(k));
    refreshSession<remote.ApiStaff>().then((r) => {
      if (r) setUser(remote.toStaff(r.user));
      setReady(true);
    });
  }, []);

  // Đổi người dùng → tải dữ liệu theo quyền; đăng xuất → xóa sạch.
  useEffect(() => {
    if (user) {
      reload();
    } else {
      for (const set of [setOrders, setProducts, setCategories, setSuppliers, setMoves, setReviews, setPosts, setStores, setPromos, setStaff, setCustomers, setNotifications, setBranches] as ((v: never[]) => void)[]) set([]);
      setDashboard(null);
      setAuditLog([]);
      setMyActivity([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Chuông thông báo: tải lại mỗi 60 giây khi đang đăng nhập (đơn mới từ website, đánh giá mới)
  useEffect(() => {
    if (!user) return;
    const t = setInterval(() => reloadSome(["notifications"]).catch(() => {}), 60_000);
    return () => clearInterval(t);
  }, [user, reloadSome]);

  /** Sau khi ghi: làm mới số liệu tổng hợp, lỗi thì bỏ qua (không làm hỏng thao tác chính). */
  const refreshDerived = useCallback(() => {
    reloadSome(DERIVED).catch(() => {});
  }, [reloadSome]);

  // useCallback: trang Tổng quan gọi trong useEffect khi mở trang
  const refreshDashboard = useCallback((date?: string) => run(async () => setDashboard(await remote.loadDashboard(date))), [run]);
  const refreshCustomers = useCallback(() => run(async () => setCustomers(await remote.loadCustomers())), [run]);

  const refreshReviews = useCallback(() => run(() => reloadSome(["reviews"])), [run, reloadSome]);

  /* ───── Nhật ký ───── */

  const toEntry = (a: remote.RemoteAudit): AuditEntry => ({ ...a, id: String(a.id) });
  // useCallback để tham chiếu ổn định: các trang gọi trong useEffect khi mở trang.
  const refreshAuditLog = useCallback(() => run(async () => setAuditLog((await remote.loadAudit()).map(toEntry))), [run]);
  const refreshMyActivity = useCallback(() => run(async () => setMyActivity((await remote.loadMyActivity()).map(toEntry))), [run]);

  /* ───── Đơn hàng ───── */

  const putOrder = useCallback((o: Order) => setOrders((l) => l.map((x) => (x.code === o.code ? o : x))), []);
  /** Đổi trạng thái / hủy có thể trừ hoặc hoàn kho → tải lại sản phẩm + thẻ kho. */
  const orderAction = useCallback(
    (fn: () => Promise<Order>, touchesStock: boolean) =>
      run(async () => {
        putOrder(await fn());
        if (touchesStock) await reloadSome(["products", "moves"]);
        refreshDerived();
      }),
    [run, putOrder, reloadSome, refreshDerived],
  );

  /** Gọi API rồi tải lại các collection bị ảnh hưởng. */
  const mutate = useCallback((fn: () => Promise<unknown>, keys: Remote[]) => run(async () => {
    await fn();
    await reloadSome(keys);
    refreshDerived();
  }), [run, reloadSome, refreshDerived]);

  /** Gọi API riêng của trang; ghi thành công → tải lại `reload` + số liệu tổng hợp. */
  const call = useCallback(
    async <A, T>(api: A, fn: (api: A) => Promise<T>, reload?: Remote[]): Promise<{ error: Result; data?: T }> => {
      try {
        const data = await fn(api);
        if (reload) {
          await reloadSome(reload).catch(() => {});
          refreshDerived();
        }
        return { error: null, data };
      } catch (e) {
        return { error: fail(e) };
      }
    },
    [fail, reloadSome, refreshDerived],
  );

  // useCallback: các trang gọi trong useEffect khi mở trang / đổi bộ lọc
  const paymentsCall = useCallback(<T,>(fn: (api: typeof remote.payments) => Promise<T>, reload?: Remote[]) => call(remote.payments, fn, reload), [call]);
  const preordersCall = useCallback(<T,>(fn: (api: typeof remote.preorders) => Promise<T>, reload?: Remote[]) => call(remote.preorders, fn, reload), [call]);
  const branchCall = useCallback(<T,>(fn: (api: typeof remote.branchStock) => Promise<T>, reload?: Remote[]) => call(remote.branchStock, fn, reload), [call]);
  const returnsCall = useCallback(<T,>(fn: (api: typeof remote.returns) => Promise<T>, reload?: Remote[]) => call(remote.returns, fn, reload), [call]);

  /* ───── Context value ───── */

  const value = useMemo<Admin>(
    () => ({
      ready,
      user,
      can,
      login: async (email, pw) => {
        try {
          const r = await remote.login(email.trim(), pw);
          setAccessToken(r.accessToken);
          setUser(remote.toStaff(r.user));
          return null;
        } catch (e) {
          return fail(e);
        }
      },
      logout: async () => {
        await remote.logout().catch(() => {});
        setAccessToken(null);
        setUser(null);
      },
      updateProfile: (f) => run(async () => setUser(await remote.updateMe(f))),
      theme,
      toggleTheme: () => setTheme((t) => (t === "dark" ? "light" : "dark")),

      syncing,
      syncError,
      reload,

      auditLog,
      refreshAuditLog,
      refreshCustomers,
      myActivity,
      refreshMyActivity,

      dashboard,
      refreshDashboard,
      notifications,
      customers,
      chatbotCall: async (fn) => {
        try {
          return { error: null, data: await fn(remote.chatbot) };
        } catch (e) {
          return { error: fail(e) };
        }
      },
      paymentsCall,
      returnsCall,
      preordersCall,
      branchCall,
      branches,
      getCustomer: async (key) => {
        try {
          return { error: null, customer: await remote.loadCustomer(key) };
        } catch (e) {
          return { error: fail(e) };
        }
      },

      orders,
      askAssistant: async (messages) => {
        try {
          return await remote.askAssistant(messages);
        } catch (e) {
          return { error: fail(e) };
        }
      },
      printInvoice: async (code) => {
        const w = window.open("", "_blank", "width=820,height=920");
        if (!w) return "Trình duyệt đã chặn cửa sổ in. Hãy cho phép popup cho trang này.";
        w.document.write("<p style=\"font:14px system-ui;padding:24px\">Đang tải hóa đơn…</p>");
        try {
          const html = await remote.invoiceHtml(code);
          w.document.open();
          w.document.write(html);
          w.document.close();
          w.focus();
          w.print();
          return null;
        } catch (e) {
          w.close();
          return fail(e);
        }
      },
      setOrderStatus: (code, ship, extra = {}) => orderAction(() => remote.setOrderStatus(code, ship, extra), true),
      setOrderPayment: (code, paid) => orderAction(() => remote.setOrderPayment(code, paid), false),
      cancelOrder: (code, reason) => orderAction(() => remote.cancelOrder(code, reason), true),
      addOrderNote: (code, note) => orderAction(() => remote.addOrderNote(code, note), false),
      exportOrders: (f) => run(() => remote.exportOrders(f)),

      products,
      // Tạo mới có thể ghi phiếu tồn đầu kỳ → tải lại thẻ kho
      saveProduct: (input, origSku) => mutate(() => remote.saveProduct(input, origSku), origSku ? ["products"] : ["products", "moves"]),
      uploadImage: async (file) => {
        try {
          return { error: null, url: await remote.uploadImage(file) };
        } catch (e) {
          return { error: fail(e) };
        }
      },
      setProductStatus: (skus, status) => mutate(() => remote.setProductStatus(skus, status), ["products"]),
      deleteProducts: async (skus) => {
        let discontinued: string[] = [];
        const error = await mutate(async () => {
          discontinued = (await remote.deleteProducts(skus)).discontinued;
        }, ["products"]);
        return { error, discontinued };
      },

      categories,
      // Đổi slug → server đổi product.category
      saveCategory: (input, id) => mutate(() => (id ? remote.updateCategory(id, input) : remote.createCategory(input)), ["categories", "products"]),
      toggleCategory: (c, key) =>
        run(async () => {
          const next = await remote.updateCategory(c.id, { [key]: !c[key] });
          setCategories((l) => l.map((x) => (x.id === next.id ? next : x)));
        }),
      deleteCategory: (id) =>
        run(async () => {
          await remote.deleteCategory(id);
          setCategories((l) => l.filter((x) => x.id !== id));
        }),

      suppliers,
      saveSupplier: (s, id) => mutate(() => remote.saveSupplier(s, id), ["suppliers"]),
      deleteSupplier: async (id) => {
        let result: "deleted" | "deactivated" | undefined;
        const error = await mutate(async () => {
          result = (await remote.deleteSupplier(id)).result;
        }, ["suppliers"]);
        return { error, result };
      },

      moves,
      importStock: async (body) => {
        let slip: string | undefined;
        const error = await mutate(async () => {
          slip = (await remote.importStock(body)).slip;
        }, ["products", "moves", "suppliers"]);
        return { error, slip };
      },
      stocktake: async (body) => {
        let slip: string | null | undefined;
        const error = await mutate(async () => {
          slip = (await remote.stocktake(body)).slip;
        }, ["products", "moves"]);
        return { error, slip };
      },

      reviews,
      refreshReviews,
      updateReview: (id, patch) =>
        run(async () => {
          const r = await remote.patchReview(id, patch);
          setReviews((l) => l.map((x) => (x.id === id ? r : x)));
          refreshDerived();
        }),
      posts,
      savePost: (input, origSlug) => mutate(() => remote.savePost(input, origSlug), ["posts"]),
      deletePost: (slug) =>
        run(async () => {
          await remote.deletePost(slug);
          setPosts((l) => l.filter((x) => x.slug !== slug));
        }),

      stores,
      saveStore: (s, id) => mutate(() => remote.saveStore(s, id), ["stores", "branches"]),
      deleteStore: (id) =>
        run(async () => {
          await remote.deleteStore(id);
          setStores((l) => l.filter((x) => x.id !== id));
          reloadSome(["branches"]).catch(() => {});
        }),

      promos,
      savePromo: (p, isNew) => mutate(() => remote.savePromo(p, isNew), ["promos"]),
      deletePromo: async (code) => {
        let result: "deleted" | "paused" | undefined;
        const error = await mutate(async () => {
          result = (await remote.deletePromo(code)).result;
        }, ["promos"]);
        return { error, result };
      },

      staff,
      saveStaff: (s, id) =>
        mutate(async () => {
          const saved = await remote.saveStaff(s, id);
          if (saved.id === user?.id) setUser(saved); // sửa chính mình → cập nhật tên trên thanh bên
        }, ["staff"]),
      resetStaffPassword: (id, pw) => run(() => remote.resetStaffPassword(id, pw)),
    }),
    [ready, user, can, fail, run, mutate, paymentsCall, returnsCall, preordersCall, branchCall, branches, reloadSome, refreshDerived, refreshDashboard, refreshCustomers, dashboard, notifications, customers, theme, setTheme, syncing, syncError, reload, auditLog, refreshAuditLog, myActivity, refreshMyActivity,
      orders, orderAction, products, categories, suppliers, moves, reviews, posts, stores, promos, staff],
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
  promos: "/khuyen-mai", staff: "/nhan-vien", audit: "/nhat-ky", chatbot: "/chatbot",
  payments: "/thanh-toan", preorders: "/dat-truoc", branchStock: "/ton-chi-nhanh", profile: "/ho-so",
};

export function pageOf(path: string): AdminPage {
  const hit = (Object.entries(PAGE_PATH) as [AdminPage, string][]).filter(([, p]) => p !== "/" && path.startsWith(p));
  return hit[0]?.[0] ?? "dashboard";
}

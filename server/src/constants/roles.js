// API.md §4: PHẢI trùng ROLES trong admin/lib/data.ts.
export const ROLES = {
  owner: { label: "Chủ shop", pages: ["dashboard", "orders", "payments", "products", "categories", "inventory", "suppliers", "news", "customers", "reviews", "stores", "promos", "staff", "audit", "chatbot", "profile"] },
  manager: { label: "Quản lý", pages: ["dashboard", "orders", "payments", "products", "categories", "inventory", "suppliers", "news", "customers", "reviews", "stores", "promos", "audit", "chatbot", "profile"] },
  sales: { label: "Nhân viên bán hàng", pages: ["dashboard", "orders", "payments", "customers", "reviews", "promos", "profile"] },
  warehouse: { label: "Kho / giao hàng", pages: ["orders", "products", "categories", "inventory", "suppliers", "profile"] },
  editor: { label: "Biên tập tin tức", pages: ["news", "stores", "profile"] },
};

export const ROLE_KEYS = Object.keys(ROLES);

export const canAccess = (role, page) => Boolean(ROLES[role]?.pages.includes(page));

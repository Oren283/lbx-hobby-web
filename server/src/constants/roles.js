// API.md §4: PHẢI trùng ROLES trong admin/lib/data.ts.
export const ROLES = {
  owner: { label: "Chủ shop", pages: ["dashboard", "orders", "products", "categories", "inventory", "suppliers", "news", "customers", "reviews", "stores", "promos", "staff", "audit", "chatbot", "payments", "preorders", "branchStock", "profile"] },
  manager: { label: "Quản lý", pages: ["dashboard", "orders", "products", "categories", "inventory", "suppliers", "news", "customers", "reviews", "stores", "promos", "staff", "audit", "chatbot", "payments", "preorders", "branchStock", "profile"] },
  sales: { label: "Nhân viên bán hàng", pages: ["dashboard", "orders", "customers", "reviews", "promos", "payments", "preorders", "profile"] },
  warehouse: { label: "Kho / giao hàng", pages: ["orders", "products", "categories", "inventory", "suppliers", "preorders", "branchStock", "profile"] },
  editor: { label: "Biên tập tin tức", pages: ["news", "stores", "profile"] },
};

export const ROLE_KEYS = Object.keys(ROLES);

export const canAccess = (role, page) => Boolean(ROLES[role]?.pages.includes(page));

import { z } from "zod";

// API.md §1.4: page (1-based), limit (mặc định 20, tối đa 100)
export const paginationSchema = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const skipOf = ({ page, limit }) => (page - 1) * limit;

/** "a,b,c" → ["a","b","c"] */
export const csv = (s) => (s ? String(s).split(",").map((x) => x.trim()).filter(Boolean) : []);

/** "-createdAt" → { createdAt: -1 }; chỉ nhận field trong whitelist. */
export function parseSort(sort, allowed, fallback) {
  if (!sort) return fallback;
  const desc = sort.startsWith("-");
  const field = desc ? sort.slice(1) : sort;
  return allowed.includes(field) ? { [field]: desc ? -1 : 1 } : fallback;
}

export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

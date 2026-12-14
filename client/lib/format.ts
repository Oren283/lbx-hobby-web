/** 8091000 → "8.091.000₫" (dấu chấm phân cách nghìn, ₫ hậu tố, không khoảng trắng) */
export const vnd = (n: number) => Math.round(n || 0).toLocaleString("de-DE") + "₫";

/** "2026-12" → "tháng 12/2026" */
export const releaseLabel = (ym?: string) => {
  const [y, m] = (ym ?? "").split("-");
  return y && m ? `tháng ${+m}/${y}` : "";
};

export const discountPct = (price: number, oldPrice?: number) =>
  oldPrice && oldPrice > price ? Math.round((1 - price / oldPrice) * 100) : 0;

/** Bỏ dấu tiếng Việt → slug URL */
export function slugify(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const p2 = (n: number) => String(n).padStart(2, "0");
/** "dd/mm/yyyy hh:mm" */
export function nowVN(d = new Date()) {
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// Giống client/lib/format.ts → slug trùng khớp giữa frontend và backend.
export function slugify(s) {
  return String(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Chữ thường, bỏ dấu: dùng cho tìm kiếm không phân biệt dấu (API.md §10 searchText). */
export const foldText = (s) => slugify(s).replace(/-/g, " ");

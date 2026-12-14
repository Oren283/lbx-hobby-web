import { foldText } from "./slugify.js";
import { escapeRegex } from "./query.js";

/**
 * Điều kiện tìm theo `searchText`: chuỗi con không phân biệt dấu (API.md §10), và từ 4 ký tự trở lên thì bỏ qua cả
 * khoảng trắng / gạch nối ("ao bing" = "aobing", "mnpxh03" = "MNP-XH03"). Biến thể này chỉ khớp từ đầu một từ
 * để không dính bừa giữa hai từ.
 */
export function textFilter(q) {
  const folded = foldText(q);
  const plain = { searchText: { $regex: escapeRegex(folded) } };
  const chars = folded.replace(/[^a-z0-9]/g, "");
  if (chars.length < 4) return plain;
  return { $or: [plain, { searchText: { $regex: `(^|[^a-z0-9])${chars.split("").join("[^a-z0-9]*")}` } }] };
}

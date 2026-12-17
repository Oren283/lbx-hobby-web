// Báo storefront (client Next.js) xóa cache ngay khi admin đổi dữ liệu: POST {STOREFRONT_REVALIDATE_URL} { tags }.
// Không chặn request của admin: gửi nền, lỗi chỉ ghi log (storefront vẫn tự làm mới sau tối đa 60 giây).
import { env } from "../config/env.js";

/** Đối tượng trong nhật ký (audit target) → loại dữ liệu storefront đang cache (client/lib/catalog.ts). */
const TAGS_BY_TARGET = {
  "Sản phẩm": ["products"],
  "Danh mục": ["categories", "products"],
  "Kho hàng": ["products"], // tồn kho → "Hết hàng" / số lượng có thể bán
  "Đơn hàng": ["products"], // xuất / hoàn kho, số đã bán
  "Đánh giá": ["products"],
  "Đặt trước": ["products"], // mở / đóng đợt đặt trước đổi tiền cọc của sản phẩm // điểm sao trung bình
  "Tin tức": ["posts"],
  "Cửa hàng": ["stores"],
};

let warned = false;

export function revalidateStorefront(target) {
  const tags = TAGS_BY_TARGET[target];
  if (!tags || env.isTest || !env.REVALIDATE_SECRET) return;
  fetch(env.STOREFRONT_REVALIDATE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-revalidate-secret": env.REVALIDATE_SECRET },
    body: JSON.stringify({ tags }),
    signal: AbortSignal.timeout(3000),
  })
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      warned = false;
    })
    .catch((e) => {
      // Chỉ cảnh báo một lần cho tới khi gọi được lại (storefront tắt khi dev là chuyện thường)
      if (!warned) console.warn(`⚠️  Không báo được storefront làm mới cache (${env.STOREFRONT_REVALIDATE_URL}): ${e.message}`);
      warned = true;
    });
}

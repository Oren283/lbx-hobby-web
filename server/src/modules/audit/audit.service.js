import { AuditLog } from "./auditLog.model.js";
import { revalidateStorefront } from "../../utils/storefront.js";

/**
 * Ghi nhật ký cho mọi thao tác admin thành công (API.md §8.8).
 * Ví dụ: audit(req, "Thêm sản phẩm", "Sản phẩm", "MB0355 · Tên sản phẩm")
 */
export function audit(req, action, target, detail = "", { session, by } = {}) {
  const actor = req.staff?.name;
  const doc = {
    by: by ?? actor ?? "Hệ thống",
    staffId: req.staff?._id,
    action,
    target,
    detail,
    ip: req.ip,
  };
  // Mọi thao tác ghi của admin đều qua đây → cũng là nơi báo storefront làm mới cache (gửi nền, không chờ)
  revalidateStorefront(target);
  return AuditLog.create([doc], session ? { session } : undefined);
}

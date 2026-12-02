import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";

// API.md §2.12: append-only, chỉ server ghi.
const auditLogSchema = new mongoose.Schema(
  {
    t: { type: Date, default: Date.now },
    by: { type: String, required: true },
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: "Staff" },
    action: { type: String, required: true }, // "Hủy đơn", "Nhập kho", …
    target: { type: String, required: true }, // "Đơn hàng", "Sản phẩm", …
    detail: { type: String, default: "" },
    ip: String,
  },
  { collection: "audit_logs" },
);

auditLogSchema.index({ t: -1 });
auditLogSchema.index({ action: 1, t: -1 });
auditLogSchema.plugin(toJSONPlugin);

export const AuditLog = mongoose.model("AuditLog", auditLogSchema);

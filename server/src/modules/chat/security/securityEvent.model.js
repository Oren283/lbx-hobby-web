import mongoose from "mongoose";
import { toJSONPlugin } from "../../../utils/mongoose.js";

// API.md §2.23: Security Audit Log của AI (cả LBX Bot và Trợ lý admin). Append-only, chỉ server ghi.
// KHÔNG lưu nội dung câu hỏi / câu trả lời, mật khẩu, token hay IP thô: chỉ loại sự kiện, tên công cụ, mã người dùng.
export const SECURITY_EVENT_TYPES = [
  "PROMPT_INJECTION", // tin nhắn của người dùng giống chiếm quyền prompt
  "INDIRECT_INJECTION", // chỉ dẫn chèn nằm trong kết quả công cụ / RAG (đã bị vô hiệu)
  "TOOL_DENIED", // model gọi công cụ ngoài allowlist hoặc ngoài quyền vai trò
  "TOOL_INVALID_ARGS", // tham số không qua zod
  "TOOL_LIMIT", // vượt số lần gọi công cụ trong một câu hỏi
  "AUTH_REVOKED", // token hết hạn / tài khoản bị khóa / đổi vai trò giữa chừng
  "DLP_REDACTED", // đã che dữ liệu nhạy cảm trước khi gửi AI
  "OUTPUT_BLOCKED", // câu trả lời lộ prompt hệ thống (canary)
  "RATE_LIMITED", // vượt tần suất / hạn mức
  "KILL_SWITCH", // bật / tắt công tắc khẩn cấp
  "ANOMALY", // nhiều sự kiện xấu liên tiếp từ cùng một người
];

const schema = new mongoose.Schema(
  {
    t: { type: Date, default: Date.now },
    realm: { type: String, enum: ["client", "admin"], required: true },
    type: { type: String, enum: SECURITY_EVENT_TYPES, required: true },
    severity: { type: String, enum: ["low", "medium", "high", "critical"], default: "medium" },
    actor: { type: String, required: true }, // "staff:<id>" | "customer:<id>" | "ip:<sha256 8 ký tự>"
    actorName: String, // tên nhân viên (admin) để chủ shop đọc nhanh; không lưu tên khách
    role: String,
    tool: String,
    detail: { type: String, default: "", maxlength: 300 }, // mô tả ngắn, không chứa nội dung người dùng
  },
  { collection: "ai_security_events" },
);

schema.index({ t: -1 });
schema.index({ actor: 1, t: -1 });
schema.index({ type: 1, t: -1 });
schema.index({ t: 1 }, { expireAfterSeconds: 180 * 24 * 3600, name: "ttl_180d" });
schema.plugin(toJSONPlugin);

export const SecurityEvent = mongoose.model("SecurityEvent", schema);

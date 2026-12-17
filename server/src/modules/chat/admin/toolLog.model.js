import mongoose from "mongoose";
import { toJSONPlugin } from "../../../utils/mongoose.js";

// API.md §2.24: mỗi lần Trợ lý AI admin chạy (hoặc bị từ chối chạy) một công cụ. Tách khỏi chat_tool_logs của LBX Bot.
// Chỉ lưu metadata: tham số đã che + cắt ngắn, không lưu kết quả hay câu hỏi.
const schema = new mongoose.Schema(
  {
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", required: true },
    role: { type: String, required: true },
    name: { type: String, required: true },
    args: { type: mongoose.Schema.Types.Mixed, default: {} },
    ok: { type: Boolean, default: true },
    denied: { type: String, default: null }, // lý do bị chặn: not_allowed | invalid_args | limit | revoked
    error: String,
    ms: { type: Number, default: 0 },
    count: Number,
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "assistant_tool_logs", minimize: false },
);

schema.index({ createdAt: -1 });
schema.index({ staffId: 1, createdAt: -1 });
schema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600, name: "ttl_90d" });
schema.plugin(toJSONPlugin);

export const AssistantToolLog = mongoose.model("AssistantToolLog", schema);

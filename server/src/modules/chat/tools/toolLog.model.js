import mongoose from "mongoose";
import { toJSONPlugin } from "../../../utils/mongoose.js";

// API.md §2.22: mỗi lần LBX Bot chạy một công cụ (router hoặc model gọi)
const chatToolLogSchema = new mongoose.Schema(
  {
    conversationId: { type: String, required: true },
    intent: { type: String, default: "khac" },
    tool: { type: String, required: true }, // nhóm trong registry, vd. AttributeSearchTool
    name: { type: String, required: true }, // hàm Gemini, vd. tim_theo_dac_diem
    source: { type: String, enum: ["router", "model"], required: true },
    args: { type: mongoose.Schema.Types.Mixed, default: {} },
    ok: { type: Boolean, default: true },
    error: String,
    ms: { type: Number, default: 0 },
    count: Number,
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "chat_tool_logs", minimize: false },
);

chatToolLogSchema.index({ createdAt: -1 });
chatToolLogSchema.index({ tool: 1, createdAt: -1 });
chatToolLogSchema.index({ conversationId: 1 });
chatToolLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600, name: "ttl_90d" });
chatToolLogSchema.plugin(toJSONPlugin);

export const ChatToolLog = mongoose.model("ChatToolLog", chatToolLogSchema);

import mongoose from "mongoose";

/** Thống kê dùng LBX Bot theo ngày giờ VN (API.md §2.15). */
const schema = new mongoose.Schema(
  {
    day: { type: String, required: true, unique: true }, // YYYY-MM-DD
    requests: { type: Number, default: 0 }, // câu hỏi đã được trả lời
    tokensIn: { type: Number, default: 0 },
    tokensOut: { type: Number, default: 0 },
    flagged: { type: Number, default: 0 }, // bị chặn vì nghi prompt injection
    blocked: { type: Number, default: 0 }, // bị chặn vì hết hạn mức ngày / bot tắt
    failures: { type: Number, default: 0 }, // Gemini lỗi
    // Trợ lý AI admin, đếm riêng (API.md §7.16)
    adminRequests: { type: Number, default: 0 },
    adminTokensIn: { type: Number, default: 0 },
    adminTokensOut: { type: Number, default: 0 },
    adminFlagged: { type: Number, default: 0 },
    adminBlocked: { type: Number, default: 0 },
  },
  { collection: "chat_usage" },
);

export const ChatUsage = mongoose.model("ChatUsage", schema);

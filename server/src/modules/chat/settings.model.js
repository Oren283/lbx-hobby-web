import mongoose from "mongoose";

/** Cấu hình LBX Bot chỉnh được từ admin (API.md §2.14). Một document duy nhất (key = "main"). */
const schema = new mongoose.Schema(
  {
    key: { type: String, default: "main", unique: true },
    enabled: { type: Boolean, default: true },
    dailyPerIp: { type: Number, default: 100, min: 0 }, // số câu hỏi / IP / ngày, 0 = không giới hạn
    dailyTokens: { type: Number, default: 1_000_000, min: 0 }, // tổng token Gemini / ngày cho cả shop, 0 = không giới hạn
    minScore: { type: Number, default: 0.65, min: 0, max: 1 },
    topK: { type: Number, default: 5, min: 1, max: 10 },
    maxOutputTokens: { type: Number, default: 2048, min: 256, max: 8192 },
  },
  { collection: "chat_settings", timestamps: true },
);

export const ChatSettings = mongoose.model("ChatSettings", schema);

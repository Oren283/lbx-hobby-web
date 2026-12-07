import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
    at: { type: Date, default: Date.now },
    skus: [String], // thẻ sản phẩm đã hiện (tin của bot)
    tokensIn: Number,
    tokensOut: Number,
    ms: Number,
    flagged: Boolean, // bị chặn / thay vì nghi prompt injection
  },
  { _id: false },
);

/** Nhật ký hội thoại LBX Bot (API.md §2.13). Không lưu IP hay thông tin tài khoản. */
const conversationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    turns: { type: Number, default: 0 },
    tokensIn: { type: Number, default: 0 },
    tokensOut: { type: Number, default: 0 },
    flagged: { type: Number, default: 0 },
    messages: [messageSchema],
  },
  { collection: "chat_conversations", timestamps: true },
);
conversationSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });

export const Conversation = mongoose.model("Conversation", conversationSchema);

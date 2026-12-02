import mongoose from "mongoose";

// API.md §3: refresh token lưu dạng hash, xoay vòng mỗi lần refresh, TTL index tự xóa khi hết hạn.
const refreshTokenSchema = new mongoose.Schema(
  {
    realm: { type: String, enum: ["customer", "staff"], required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    impersonatorId: { type: mongoose.Schema.Types.ObjectId }, // owner đang đăng nhập thay (chỉ realm staff)
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    revokedAt: Date,
    userAgent: String,
    ip: String,
  },
  { timestamps: true, collection: "refresh_tokens" },
);

export const RefreshToken = mongoose.model("RefreshToken", refreshTokenSchema);

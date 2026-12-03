import mongoose from "mongoose";

// API.md §6.1 quên mật khẩu: mỗi khách tối đa 1 mã đang hiệu lực. Mã 6 số chỉ lưu dạng hash, TTL index tự xóa khi hết hạn.
const passwordResetSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true, unique: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 }, // số lần nhập sai
    // Sau khi xác thực mã đúng: phiếu đặt lại (random, lưu hash) dùng 1 lần cho bước đặt mật khẩu mới
    resetTokenHash: { type: String },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true, collection: "password_resets" },
);

export const PasswordReset = mongoose.model("PasswordReset", passwordResetSchema);

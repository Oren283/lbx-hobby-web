import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { toJSONPlugin } from "../../utils/mongoose.js";

// API.md §2.4
const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    // Tài khoản tạo bằng Google chưa có mật khẩu (đặt sau ở trang tài khoản)
    passwordHash: { type: String, select: false },
    googleUid: { type: String, unique: true, sparse: true, select: false }, // Firebase uid khi đã liên kết Google
    wishlist: { type: [String], default: [] }, // skus
  },
  { timestamps: true, collection: "customers" },
);

customerSchema.plugin(toJSONPlugin);

customerSchema.methods.setPassword = async function (plain) {
  this.passwordHash = await bcrypt.hash(plain, 12);
};
customerSchema.methods.checkPassword = function (plain) {
  return this.passwordHash ? bcrypt.compare(plain, this.passwordHash) : Promise.resolve(false);
};
/** Shape "User" cho storefront: { id, name, email, phone? } */
customerSchema.methods.toUser = function () {
  return { id: String(this._id), name: this.name, email: this.email, ...(this.phone ? { phone: this.phone } : {}) };
};
/** /me: thêm hasPassword (cần chọn +passwordHash) để trang đổi mật khẩu biết có hỏi mật khẩu cũ không. */
customerSchema.methods.toMe = function () {
  return { ...this.toUser(), hasPassword: Boolean(this.passwordHash) };
};

export const Customer = mongoose.model("Customer", customerSchema);

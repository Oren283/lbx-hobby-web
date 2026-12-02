import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { toJSONPlugin } from "../../utils/mongoose.js";

// API.md §2.4
const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    passwordHash: { type: String, required: true, select: false },
    wishlist: { type: [String], default: [] }, // skus
  },
  { timestamps: true, collection: "customers" },
);

customerSchema.plugin(toJSONPlugin);

customerSchema.methods.setPassword = async function (plain) {
  this.passwordHash = await bcrypt.hash(plain, 12);
};
customerSchema.methods.checkPassword = function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};
/** Shape "User" cho storefront: { id, name, email, phone? } */
customerSchema.methods.toUser = function () {
  return { id: String(this._id), name: this.name, email: this.email, ...(this.phone ? { phone: this.phone } : {}) };
};

export const Customer = mongoose.model("Customer", customerSchema);

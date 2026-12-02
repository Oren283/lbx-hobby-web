import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { toJSONPlugin } from "../../utils/mongoose.js";
import { ROLE_KEYS } from "../../constants/roles.js";

// API.md §2.11: nhân viên không bao giờ bị xóa, chỉ đặt active = false.
const staffSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true, default: "" },
    role: { type: String, enum: ROLE_KEYS, required: true },
    active: { type: Boolean, default: true },
    passwordHash: { type: String, required: true, select: false },
    lastLoginAt: Date,
  },
  { timestamps: true, collection: "staff" },
);

staffSchema.plugin(toJSONPlugin);

staffSchema.methods.setPassword = async function (plain) {
  this.passwordHash = await bcrypt.hash(plain, 12);
};
staffSchema.methods.checkPassword = function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

export const Staff = mongoose.model("Staff", staffSchema);

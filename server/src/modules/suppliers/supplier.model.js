import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";
import { SUPPLIER_STATUS } from "../../constants/enums.js";

// API.md §2.9 (admin only)
const supplierSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true }, // NCC001
    name: { type: String, required: true, trim: true },
    contact: { type: String, default: "", trim: true },
    phone: { type: String, default: "", trim: true },
    email: { type: String, default: "", trim: true, lowercase: true },
    address: { type: String, default: "", trim: true },
    status: { type: String, enum: SUPPLIER_STATUS, default: "ACTIVE" },
  },
  { timestamps: true, collection: "suppliers" },
);

supplierSchema.plugin(toJSONPlugin);

export const Supplier = mongoose.model("Supplier", supplierSchema);

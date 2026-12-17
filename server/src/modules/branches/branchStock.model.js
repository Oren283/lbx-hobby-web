import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";

// API.md §2.20: tồn theo sản phẩm × chi nhánh. Không có dòng = 0. product.stock = Σ qty (§8.21).
const branchStockSchema = new mongoose.Schema(
  {
    sku: { type: String, required: true, uppercase: true },
    storeId: { type: mongoose.Schema.Types.ObjectId, ref: "Store", required: true },
    qty: { type: Number, default: 0, min: 0 },
  },
  { timestamps: { createdAt: false, updatedAt: true }, collection: "branch_stocks" },
);

branchStockSchema.index({ sku: 1, storeId: 1 }, { unique: true });
branchStockSchema.index({ storeId: 1 });
branchStockSchema.plugin(toJSONPlugin);

export const BranchStock = mongoose.model("BranchStock", branchStockSchema);

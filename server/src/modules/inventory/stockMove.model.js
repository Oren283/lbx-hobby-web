import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";
import { STOCK_DIR, STOCK_MOVE_TYPE } from "../../constants/enums.js";

// API.md §2.10: append-only
const stockMoveSchema = new mongoose.Schema(
  {
    slip: { type: String, required: true }, // PN0012, XK3528, TH0001, KK0004
    dir: { type: String, enum: STOCK_DIR, required: true },
    type: { type: String, enum: STOCK_MOVE_TYPE, required: true },
    sku: { type: String, required: true, uppercase: true },
    qty: { type: Number, required: true }, // có dấu: + nhập, − xuất
    unitCost: { type: Number, default: 0 },
    note: { type: String, default: "" },
    by: { type: String, required: true },
    supplierId: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier" },
    orderCode: String,
    storeId: { type: mongoose.Schema.Types.ObjectId, ref: "Store" }, // chi nhánh (API.md §8.21)
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "stock_moves" },
);

stockMoveSchema.index({ sku: 1, createdAt: -1 });
stockMoveSchema.index({ slip: 1 });
stockMoveSchema.index({ supplierId: 1 });
stockMoveSchema.index({ storeId: 1, createdAt: -1 });
stockMoveSchema.index({ orderCode: 1 });
stockMoveSchema.plugin(toJSONPlugin);

stockMoveSchema.methods.toApi = function () {
  const o = this.toJSON();
  if (o.storeId) o.storeId = String(o.storeId);
  if (o.supplierId) o.supplierId = String(o.supplierId);
  return o;
};

export const StockMove = mongoose.model("StockMove", stockMoveSchema);

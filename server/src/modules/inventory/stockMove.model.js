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
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "stock_moves" },
);

stockMoveSchema.index({ sku: 1, createdAt: -1 });
stockMoveSchema.index({ slip: 1 });
stockMoveSchema.index({ supplierId: 1 });
stockMoveSchema.plugin(toJSONPlugin);

export const StockMove = mongoose.model("StockMove", stockMoveSchema);

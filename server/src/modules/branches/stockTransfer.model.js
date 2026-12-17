import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";

// API.md §2.21: phiếu chuyển kho CK…, append-only (lịch sử điều chuyển)
const lineSchema = new mongoose.Schema({ sku: String, name: String, qty: Number }, { _id: false });

const stockTransferSchema = new mongoose.Schema(
  {
    slip: { type: String, required: true, unique: true },
    fromStoreId: { type: mongoose.Schema.Types.ObjectId, ref: "Store", required: true },
    toStoreId: { type: mongoose.Schema.Types.ObjectId, ref: "Store", required: true },
    fromName: String,
    toName: String,
    lines: { type: [lineSchema], default: [] },
    note: { type: String, default: "" },
    by: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "stock_transfers" },
);

stockTransferSchema.index({ createdAt: -1 });
stockTransferSchema.plugin(toJSONPlugin);

stockTransferSchema.methods.toApi = function () {
  const o = this.toJSON();
  o.fromStoreId = String(o.fromStoreId);
  o.toStoreId = String(o.toStoreId);
  return o;
};

export const StockTransfer = mongoose.model("StockTransfer", stockTransferSchema);

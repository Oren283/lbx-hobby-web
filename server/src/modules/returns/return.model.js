import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";
import { RETURN_STATUS, RETURN_REASON, RETURN_RESOLUTION } from "../../constants/enums.js";

// API.md §2.26
const itemSchema = new mongoose.Schema(
  { sku: { type: String, required: true }, name: { type: String, required: true }, price: { type: Number, required: true }, qty: { type: Number, required: true, min: 1 } },
  { _id: false },
);
const logSchema = new mongoose.Schema({ t: { type: Date, default: Date.now }, msg: String, by: String }, { _id: false });

const returnSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    orderCode: { type: String, required: true },
    customer: { name: String, phone: String, email: String },
    items: { type: [itemSchema], validate: (v) => v.length > 0 },
    reason: { type: String, enum: RETURN_REASON, required: true },
    resolution: { type: String, enum: RETURN_RESOLUTION, required: true },
    note: { type: String, default: "" },
    status: { type: String, enum: RETURN_STATUS, default: "REQUESTED" },
    restocked: { type: Boolean, default: false },
    refundAmount: { type: Number, default: 0 },
    staffNote: { type: String, default: "" },
    log: { type: [logSchema], default: [] }, // append-only
  },
  { timestamps: true, collection: "return_requests", optimisticConcurrency: true },
);

returnSchema.index({ orderCode: 1, createdAt: -1 });
returnSchema.index({ status: 1, createdAt: -1 });
returnSchema.plugin(toJSONPlugin);

returnSchema.methods.addLog = function (msg, by) {
  this.log.push({ t: new Date(), msg, by });
};

/** Storefront không nhận log (nhật ký nội bộ có tên nhân viên). */
returnSchema.methods.toApi = function ({ admin = false } = {}) {
  const o = this.toJSON();
  if (!admin) delete o.log;
  return o;
};

/** Tổng tiền các dòng trả: mức hoàn tối đa. */
returnSchema.methods.value = function () {
  return this.items.reduce((s, x) => s + x.price * x.qty, 0);
};

export const ReturnRequest = mongoose.model("ReturnRequest", returnSchema);

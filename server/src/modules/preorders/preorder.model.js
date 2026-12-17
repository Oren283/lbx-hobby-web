import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";
import { PREORDER_STATUS } from "../../constants/enums.js";

// API.md §2.19: đợt đặt trước (hàng Order) của một sản phẩm
const preorderSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true }, // DT0001
    sku: { type: String, required: true, uppercase: true },
    productName: { type: String, required: true },
    image: String,
    status: { type: String, enum: PREORDER_STATUS, default: "OPEN" },
    slots: { type: Number, default: 0, min: 0 }, // 0 = không giới hạn suất
    deposit: { type: Number, required: true, min: 1 },
    expectedAt: { type: Date, required: true }, // ngày dự kiến hàng về
    cancelPolicy: {
      refundPercent: { type: Number, default: 0, min: 0, max: 100 }, // % tiền cọc được hoàn khi hủy
      note: { type: String, default: "" },
    },
    note: { type: String, default: "" },
    openedAt: { type: Date, default: Date.now },
    closedAt: Date,
    releasedAt: Date,
    arrivedAt: Date,
    notifiedAt: Date,
    completedAt: Date,
    receiveSlip: String, // phiếu nhập PN… khi hàng về
    notified: { type: [String], default: [] }, // mã đơn đã báo trả phần còn lại
    createdBy: { type: String, required: true },
  },
  { timestamps: true, collection: "preorder_campaigns" },
);

preorderSchema.index({ sku: 1, status: 1 });
preorderSchema.plugin(toJSONPlugin);

export const ACTIVE_PREORDER = ["OPEN", "CLOSED", "RELEASED", "ARRIVED"];

export const Preorder = mongoose.model("Preorder", preorderSchema);

import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";

// API.md §2.18: lịch sử IPN / webhook, ghi cả lần bị từ chối (sai chữ ký, trùng…)
export const WEBHOOK_RESULTS = ["PAID", "IGNORED", "DUPLICATE", "INVALID", "FAILED", "NOT_FOUND", "MISMATCH", "ERROR"];

const webhookLogSchema = new mongoose.Schema(
  {
    provider: { type: String, enum: ["vietqr", "vnpay"], required: true },
    channel: { type: String, enum: ["WEBHOOK", "IPN", "RETURN"], required: true },
    transactionId: String,
    orderCode: String,
    amount: Number,
    signatureOk: { type: Boolean, default: false },
    result: { type: String, enum: WEBHOOK_RESULTS, required: true },
    message: { type: String, default: "" },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    ip: String,
    migratedFrom: { type: mongoose.Schema.Types.ObjectId, select: false }, // payment_events cũ (chạy migration lại không nhân đôi)
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "payment_webhook_logs", minimize: false },
);

webhookLogSchema.index({ createdAt: -1 });
webhookLogSchema.index({ orderCode: 1 });
webhookLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 3600, name: "ttl_365d" });
webhookLogSchema.plugin(toJSONPlugin);

export const WebhookLog = mongoose.model("WebhookLog", webhookLogSchema);

import mongoose from "mongoose";

// Mỗi giao dịch webhook chỉ xử lý 1 lần (API.md §6.7): transactionId unique.
const paymentEventSchema = new mongoose.Schema(
  {
    provider: { type: String, enum: ["vietqr", "vnpay"], default: "vietqr" },
    transactionId: { type: String, required: true, unique: true },
    amount: Number,
    addInfo: String,
    orderCode: String,
    result: { type: String, enum: ["PAID", "IGNORED"], required: true },
    reason: String,
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "payment_events" },
);

export const PaymentEvent = mongoose.model("PaymentEvent", paymentEventSchema);

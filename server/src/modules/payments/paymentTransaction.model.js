import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";
import { PAYMENT_TX_STATUS, PAYMENT_TX_KIND, PAYMENT_TX_METHOD, PAYMENT_TX_SOURCE } from "../../constants/enums.js";

// API.md §2.17: mỗi lần thanh toán / mỗi khoản tiền đi qua là một giao dịch (§8.19)
const paymentTransactionSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true }, // GD000001
    orderCode: { type: String, required: true },
    kind: { type: String, enum: PAYMENT_TX_KIND, required: true },
    method: { type: String, enum: PAYMENT_TX_METHOD, required: true },
    source: { type: String, enum: PAYMENT_TX_SOURCE, required: true },
    ref: String, // mã tham chiếu cổng thanh toán, vd. vnp_TxnRef
    bankRef: String, // mã giao dịch ngân hàng / cổng (VietQR transactionId, vnp_TransactionNo)
    amountDue: { type: Number, required: true, min: 0 },
    amountReceived: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: PAYMENT_TX_STATUS, default: "PENDING" },
    expiresAt: Date,
    paidAt: Date,
    reason: String,
    note: { type: String, default: "" },
    reconciled: { type: Boolean, default: false },
    reconciledAt: Date,
    reconciledBy: String,
    reconcileNote: String,
    by: { type: String, default: "Hệ thống" },
  },
  { timestamps: true, collection: "payment_transactions" },
);

paymentTransactionSchema.index({ orderCode: 1, createdAt: -1 });
paymentTransactionSchema.index({ status: 1, createdAt: -1 });
paymentTransactionSchema.index({ ref: 1 });
paymentTransactionSchema.plugin(toJSONPlugin);

/** PENDING đã quá hạn đọc là EXPIRED (không cần job chạy nền). */
export const effectiveStatus = (tx, now = new Date()) => (tx.status === "PENDING" && tx.expiresAt && tx.expiresAt < now ? "EXPIRED" : tx.status);

paymentTransactionSchema.methods.toApi = function () {
  const o = this.toJSON();
  o.effectiveStatus = effectiveStatus(this);
  return o;
};

export const PaymentTransaction = mongoose.model("PaymentTransaction", paymentTransactionSchema);

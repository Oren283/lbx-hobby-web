import mongoose from "mongoose";

// Giao dịch chuyển khoản SePay (qua webhook hoặc đối soát API, API.md §6.7, §8.12). Mỗi giao dịch chỉ xử lý 1 lần: transactionId unique.
// Bảng này là bản ghi kiểm toán: chứa số tài khoản, nội dung chuyển khoản → chỉ staff có quyền tiền đọc, không ghi ra log ứng dụng.
const paymentEventSchema = new mongoose.Schema(
  {
    provider: { type: String, default: "sepay" },
    source: { type: String, enum: ["webhook", "reconciliation"], default: "webhook" },
    transactionId: { type: String, required: true, unique: true }, // webhook: payload.id của SePay · đối soát: "api:<uuid>"
    apiId: { type: String, unique: true, sparse: true }, // UUID giao dịch của SePay API v2 (đối soát), để một dòng API chỉ xử lý 1 lần
    // RECEIVED: đã lưu, đang xử lý (kẹt ở đây = lỗi giữa chừng, lần gửi lại sẽ xử lý tiếp)
    // MATCHED: giao dịch khớp đơn (đúng mã, đúng số tiền), đơn đã thanh toán → success: true
    // IGNORED: không thanh toán được đơn nào (không mã, sai tiền, đơn đã trả / đã hủy / hết hạn…) → success: false, cần người xem / hoàn tiền
    result: { type: String, enum: ["RECEIVED", "MATCHED", "IGNORED"], required: true },
    reason: String,
    orderCode: String,
    amount: Number,
    transferType: String,
    gateway: String,
    accountNumber: String,
    referenceCode: String, // mã tham chiếu ngân hàng: tra soát / khiếu nại (không unique, không dùng để chống trùng)
    transactionDate: Date,
    raw: { type: mongoose.Schema.Types.Mixed, select: false }, // payload gốc
  },
  { timestamps: true, collection: "payment_events" },
);

paymentEventSchema.index({ result: 1, createdAt: -1 });
paymentEventSchema.index({ orderCode: 1, createdAt: -1 });
paymentEventSchema.index({ referenceCode: 1 });

export const PaymentEvent = mongoose.model("PaymentEvent", paymentEventSchema);

// Con trỏ đối soát: UUID giao dịch API cuối cùng đã đọc hết (since_id của lần sau) + kết quả lần chạy gần nhất.
const syncSchema = new mongoose.Schema(
  { key: { type: String, required: true, unique: true }, sinceId: String, lastRunAt: Date, lastResult: mongoose.Schema.Types.Mixed },
  { collection: "payment_sync" },
);
export const PaymentSync = mongoose.model("PaymentSync", syncSchema);

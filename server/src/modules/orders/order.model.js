import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";
import { SHIP_STATUS, PAY_STATUS, PAYMENT_METHOD, DELIVERY_METHOD } from "../../constants/enums.js";

// API.md §2.3
const itemSchema = new mongoose.Schema(
  { sku: { type: String, required: true }, name: { type: String, required: true }, price: { type: Number, required: true }, qty: { type: Number, required: true, min: 1 }, deposit: Number, preorderId: { type: mongoose.Schema.Types.ObjectId, ref: "Preorder" } },
  { _id: false },
);
const logSchema = new mongoose.Schema({ t: { type: Date, default: Date.now }, msg: String, by: String }, { _id: false });

const orderSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    customer: {
      name: { type: String, required: true },
      phone: { type: String, required: true },
      email: { type: String, required: true, lowercase: true },
      customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer" },
    },
    method: { type: String, enum: DELIVERY_METHOD, required: true },
    address: { type: String, default: "" },
    province: { type: String, default: "" },
    storeId: { type: mongoose.Schema.Types.ObjectId, ref: "Store" },
    payment: { type: String, enum: PAYMENT_METHOD, required: true },
    paid: { type: String, enum: PAY_STATUS, default: "UNPAID" },
    ship: { type: String, enum: SHIP_STATUS, default: "PENDING" },
    carrier: String,
    track: { type: String, default: "" },
    note: { type: String, default: "" },
    promoCode: String,
    items: { type: [itemSchema], validate: (v) => v.length > 0 },
    subtotal: { type: Number, required: true },
    discount: { type: Number, default: 0 },
    fee: { type: Number, default: 0 },
    total: { type: Number, required: true },
    depositDue: Number, // đơn có hàng đặt trước: số tiền phải trả online (cọc); phần còn lại trả khi nhận
    stockOut: { type: Boolean, default: false }, // (admin) đã trừ kho
    log: { type: [logSchema], default: [] }, // append-only
    cancelReason: String,
    deliveredAt: Date, // vào DELIVERED lúc nào: mốc tính hạn đổi trả (§8.23)
    accessKeyHash: { type: String, select: false }, // sha256 của accessKey cho khách vãng lai
    confirmMailAt: { type: Date, default: null, select: false }, // đã gửi email xác nhận đặt hàng (§8.22)
  },
  // optimisticConcurrency: 2 người sửa cùng lúc → VersionError → 409 VERSION_CONFLICT
  { timestamps: true, collection: "orders", optimisticConcurrency: true },
);

orderSchema.index({ createdAt: -1 });
orderSchema.index({ ship: 1, createdAt: -1 });
orderSchema.index({ "customer.phone": 1 });
orderSchema.index({ "customer.email": 1 });
orderSchema.index({ "customer.customerId": 1 });
orderSchema.index({ "items.sku": 1 });
orderSchema.index({ "items.preorderId": 1 });
orderSchema.plugin(toJSONPlugin);

/** Số tiền cần thanh toán trước: tiền cọc nếu là đơn đặt trước, ngược lại là cả đơn. */
orderSchema.methods.dueNow = function () {
  return this.depositDue ?? this.total;
};

/** Khách còn nợ bao nhiêu (§8.24): UNPAID cả đơn, DEPOSITED phần còn lại, còn lại 0. */
orderSchema.methods.remaining = function () {
  if (this.ship === "CANCELLED") return 0;
  if (this.paid === "UNPAID") return this.total;
  if (this.paid === "DEPOSITED") return Math.max(0, this.total - this.dueNow());
  return 0;
};

/** Số tiền thanh toán online lúc này: chưa trả gì thì cọc / cả đơn, đã cọc thì phần còn lại. */
orderSchema.methods.amountDueOnline = function () {
  return this.paid === "DEPOSITED" ? this.remaining() : this.dueNow();
};

/** Thời điểm giao xong; đơn cũ chưa có deliveredAt thì lấy dòng nhật ký giao xong, cuối cùng là updatedAt. */
orderSchema.methods.deliveredTime = function () {
  if (this.deliveredAt) return this.deliveredAt;
  const line = [...(this.log ?? [])].reverse().find((l) => l.msg === "Đánh dấu đã giao" || l.msg === "Khách đã nhận hàng");
  return line?.t ?? this.updatedAt;
};

/** Trạng thái sau khi nhận `amount`: trả đủ cả đơn là PAID, mới đủ cọc là DEPOSITED. */
orderSchema.methods.paidStateFor = function (amount) {
  return amount >= this.total ? "PAID" : "DEPOSITED";
};

orderSchema.methods.addLog = function (msg, by) {
  this.log.push({ t: new Date(), msg, by });
};

/** Shape Order. Storefront không nhận stockOut (API.md §2.3). */
orderSchema.methods.toApi = function ({ admin = false } = {}) {
  const o = this.toJSON();
  delete o.accessKeyHash;
  delete o.confirmMailAt;
  if (o.customer?.customerId) o.customer.customerId = String(o.customer.customerId);
  if (o.storeId) o.storeId = String(o.storeId);
  for (const it of o.items ?? []) {
    if (!it.preorderId) continue;
    if (admin) it.preorderId = String(it.preorderId);
    else delete it.preorderId; // (admin) only
  }
  if (!admin) delete o.stockOut;
  o.remaining = this.remaining();
  return o;
};

export const Order = mongoose.model("Order", orderSchema);

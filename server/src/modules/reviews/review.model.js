import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";
import { REVIEW_STATUS } from "../../constants/enums.js";

// API.md §2.5
const reviewSchema = new mongoose.Schema(
  {
    sku: { type: String, required: true, uppercase: true },
    user: { type: String, required: true, trim: true, maxlength: 100 }, // tên hiển thị
    email: { type: String, default: "", lowercase: true, trim: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer" },
    star: { type: Number, required: true, min: 1, max: 5 },
    text: { type: String, required: true, maxlength: 2000 },
    status: { type: String, enum: REVIEW_STATUS, default: "APPROVED" },
    reply: { type: String, default: "" },
    verified: { type: Boolean, default: false }, // khách đã mua và nhận hàng (§8.25)
    orderCode: String, // đơn đã giao làm căn cứ
  },
  { timestamps: true, collection: "reviews" },
);

reviewSchema.index({ sku: 1, status: 1, createdAt: -1 });
reviewSchema.index({ customerId: 1, sku: 1 });
reviewSchema.plugin(toJSONPlugin);

/** Storefront: KHÔNG trả email / customerId của người viết (endpoint công khai). */
reviewSchema.methods.toPublic = function () {
  const { id, sku, user, star, text, status, reply, createdAt, verified } = this.toJSON();
  return { id, sku, user, star, text, status, reply, createdAt, verified: !!verified };
};

reviewSchema.methods.toAdmin = function (productName) {
  const o = this.toJSON();
  if (o.customerId) o.customerId = String(o.customerId);
  return { ...o, ...(productName ? { productName } : {}) };
};

export const Review = mongoose.model("Review", reviewSchema);

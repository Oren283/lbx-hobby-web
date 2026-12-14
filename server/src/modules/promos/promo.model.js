import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";
import { PROMO_TYPE, PROMO_STATUS } from "../../constants/enums.js";

// API.md §2.6
const promoSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    type: { type: String, enum: PROMO_TYPE, required: true },
    value: { type: Number, default: 0, min: 0 }, // % hoặc VND, 0 với FREESHIP
    minOrder: { type: Number, default: 0, min: 0 },
    used: { type: Number, default: 0, min: 0 },
    limit: { type: Number, default: 0, min: 0 }, // 0 = không giới hạn
    expiresAt: { type: Date, required: true }, // hiệu lực tới 23:59:59 giờ VN của ngày này
    status: { type: String, enum: PROMO_STATUS, default: "ACTIVE" },
    showOnSite: { type: Boolean, default: true }, // false = mã riêng, khách phải tự nhập
  },
  { timestamps: true, collection: "promos" },
);

promoSchema.plugin(toJSONPlugin);

export const Promo = mongoose.model("Promo", promoSchema);

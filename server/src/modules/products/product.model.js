import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";
import { PRODUCT_STATUS } from "../../constants/enums.js";
import { foldText } from "../../utils/slugify.js";

// API.md §2.1
const productSchema = new mongoose.Schema(
  {
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    brand: { type: String, required: true, trim: true },
    category: { type: String, default: "", lowercase: true }, // slug danh mục; "" = chưa có danh mục (storefront: "Danh mục chưa xác định")
    price: { type: Number, required: true, min: 1 },
    oldPrice: { type: Number, default: null },
    // Flash sale (API.md §8.16): khi bật và chưa hết giờ thì flashPrice là giá bán
    flashSale: { type: Boolean, default: false },
    flashPrice: { type: Number, default: null },
    flashStartsAt: { type: Date, default: null }, // server tự ghi khi bật / đổi giờ kết thúc (thanh tiến độ)
    flashEndsAt: { type: Date, default: null },
    images: { type: [String], default: [] },
    description: { type: String, default: "" },
    // Khung đặc điểm trên trang sản phẩm, admin sửa được (API.md §2.1). LBX Bot trả lời chi tiết bằng chính dữ liệu này.
    features: { type: [String], default: [] },
    specs: { type: [{ _id: false, label: { type: String, trim: true }, value: { type: String, trim: true } }], default: [] },
    // "Hàng mới về". API gọi là `isNew`, nhưng trong DB KHÔNG được đặt tên isNew: trùng thuộc tính nội bộ của
    // Mongoose (doc.isNew) làm hỏng timestamps (không gán createdAt, không cập nhật updatedAt). Đổi tên ở apiShape/toDbInput.
    newArrival: { type: Boolean, default: false },
    featured: { type: Boolean, default: false },
    isPreorder: { type: Boolean, default: false },
    // Đặt trước có cọc (API.md §8.17): tiền cọc mỗi sản phẩm và tháng phát hành "YYYY-MM"
    deposit: { type: Number, default: null },
    releaseDate: { type: String, default: null },
    status: { type: String, enum: PRODUCT_STATUS, default: "ACTIVE" },
    sold: { type: Number, default: 0 },
    ratingAvg: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },

    // (admin) only
    cost: { type: Number, default: 0, min: 0 },
    stock: { type: Number, default: 0 },
    minStock: { type: Number, default: 3 },

    // Tìm kiếm không dấu: name + brand + sku, chữ thường (API.md §10)
    searchText: { type: String, default: "" },
  },
  { timestamps: true, collection: "products" },
);

productSchema.index({ category: 1, status: 1 });
productSchema.index({ status: 1, featured: 1 });
productSchema.index({ status: 1, newArrival: 1 });
productSchema.index({ searchText: 1 });

productSchema.pre("save", function () {
  if (this.isModified("name") || this.isModified("brand") || this.isModified("sku")) {
    this.searchText = foldText(`${this.name} ${this.brand} ${this.sku}`);
  }
});

productSchema.plugin(toJSONPlugin);

const ADMIN_ONLY = ["cost", "stock", "minStock"];

/** Đổi newArrival (DB) → isNew (API.md §2.1). */
function apiShape(doc) {
  const o = doc.toJSON();
  o.isNew = Boolean(o.newArrival);
  delete o.newArrival;
  delete o.searchText;
  return o;
}

/** Input API (isNew) → field DB (newArrival). Dùng khi tạo / sửa sản phẩm. */
export function toDbInput(input) {
  const { isNew, ...rest } = input;
  return isNew === undefined ? rest : { ...rest, newArrival: isNew };
}

const FLASH_FIELDS = ["flashSale", "flashPrice", "flashStartsAt", "flashEndsAt"];

/** Flash sale đang chạy? Server là nơi quyết định giá, đồng hồ ở trình duyệt chỉ để hiển thị. */
export const flashActive = (p, now = new Date()) =>
  Boolean(p.flashSale && p.flashPrice > 0 && p.flashPrice < p.price && p.flashEndsAt && p.flashEndsAt > now);

/** Giá khách phải trả lúc này (đặt hàng, báo giá). */
export const currentPrice = (p) => (flashActive(p) ? p.flashPrice : p.price);

/** Số lượng tối đa mỗi đơn của hàng đặt trước có cọc (không phụ thuộc tồn kho). */
export const PREORDER_MAX_QTY = 10;

/** Tiền cọc mỗi sản phẩm khi giá bán là `price`; 0 = không phải hàng đặt cọc. */
export const depositOf = (p, price) => (p.isPreorder && p.deposit > 0 && p.deposit < price ? p.deposit : 0);

/** ProductPublic: bỏ field admin, thêm available = stock − held (API.md §8.3). */
productSchema.methods.toPublic = function (held = 0) {
  const o = apiShape(this);
  for (const k of ADMIN_ONLY) delete o[k];
  if (o.oldPrice == null) delete o.oldPrice;
  for (const k of FLASH_FIELDS) delete o[k];
  if (flashActive(this)) {
    // price/oldPrice ở trong flash = giá thường, để website đổi lại ngay khi đồng hồ về 0
    o.flash = { startsAt: this.flashStartsAt ?? this.updatedAt, endsAt: this.flashEndsAt, price: o.price, ...(o.oldPrice ? { oldPrice: o.oldPrice } : {}) };
    o.oldPrice ??= o.price;
    o.price = this.flashPrice;
  }
  o.available = Math.max(0, (this.stock ?? 0) - held);
  if (depositOf(this, o.price)) o.available = PREORDER_MAX_QTY;
  else delete o.deposit;
  if (!this.isPreorder || !o.releaseDate) delete o.releaseDate;
  return o;
};

/** Product đầy đủ cho admin. */
productSchema.methods.toAdmin = function () {
  return apiShape(this);
};

export const Product = mongoose.model("Product", productSchema);

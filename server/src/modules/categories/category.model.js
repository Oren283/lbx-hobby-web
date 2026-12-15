import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";

// API.md §2.2: cây nhiều cấp (tối đa MAX_DEPTH trong category.service.js), parent = null là danh mục gốc.
const categorySchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    parent: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null, index: true },
    visible: { type: Boolean, default: true },
    showInMenu: { type: Boolean, default: true },
    // Block sản phẩm trên trang chủ, độc lập với showInMenu (API.md §8.18). Không default: bản ghi cũ đọc theo homeDefault().
    showOnHome: { type: Boolean },
    image: { type: String, default: "" }, // URL tuyệt đối (POST /admin/uploads); "" = chưa có ảnh
    description: { type: String, default: "", trim: true, maxlength: 5000 }, // mô tả hiện đầu trang danh mục; "" = không có
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true, collection: "categories" },
);

categorySchema.plugin(toJSONPlugin);

/** Shape trả về: parent là id dạng string, bỏ khi là danh mục gốc. */
categorySchema.methods.toApi = function (extra = {}) {
  const o = this.toJSON();
  o.showOnHome = this.showOnHome ?? (!this.parent && this.showInMenu !== false);
  if (o.parent) o.parent = String(o.parent);
  else delete o.parent;
  return { ...o, ...extra };
};

export const Category = mongoose.model("Category", categorySchema);

import mongoose from "mongoose";

/** Vector ảnh sản phẩm cho tìm bằng ảnh (API.md §2.25). Dựng lại được bất cứ lúc nào từ product.images. */
const imageVectorSchema = new mongoose.Schema(
  {
    sku: { type: String, required: true },
    url: { type: String, required: true },
    idx: { type: Number, default: 0 }, // vị trí trong product.images (0 = ảnh bìa)
    model: { type: String, required: true },
    hash: { type: String, required: true }, // sha256(model + url): đổi ảnh hoặc model → embed lại
    vector: { type: [Number], required: true },
  },
  { collection: "product_image_vectors", timestamps: { createdAt: false, updatedAt: true } },
);

imageVectorSchema.index({ sku: 1, url: 1 }, { unique: true });

export const ImageVector = mongoose.model("ImageVector", imageVectorSchema);

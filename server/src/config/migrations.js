// Sửa dữ liệu cũ khi server khởi động. Mỗi bước an toàn khi chạy lại nhiều lần.
import mongoose from "mongoose";
import { slugify } from "../utils/slugify.js";
import { recomputeRating } from "../modules/reviews/review.service.js";
import { migrateBranchStock, migratePayments, migratePreorders } from "./migrations.modules.js";

export async function runMigrations() {
  // Đường dẫn bài viết tự tạo từng bị dư "-" ở cuối (không lưu lại được khi sửa bài).
  const posts = mongoose.connection.db.collection("posts");
  for (const p of await posts.find({ slug: /-$/ }, { projection: { slug: 1 } }).toArray()) {
    const slug = slugify(p.slug);
    if (slug && !(await posts.findOne({ slug }))) await posts.updateOne({ _id: p._id }, { $set: { slug } });
  }
  // Bỏ bước duyệt đánh giá: đánh giá cũ còn PENDING được hiện luôn, rồi tính lại điểm sản phẩm.
  const reviews = mongoose.connection.db.collection("reviews");
  const skus = await reviews.distinct("sku", { status: "PENDING" });
  if (skus.length) {
    const shown = await reviews.updateMany({ status: "PENDING" }, { $set: { status: "APPROVED" } });
    for (const sku of skus) await recomputeRating(sku);
    console.log(`🛠  Migration đánh giá: hiện ${shown.modifiedCount} đánh giá đang chờ duyệt`);
  }

  const products = mongoose.connection.db.collection("products");

  // 1. Trường "isNew" trùng thuộc tính nội bộ của Mongoose → đổi thành "newArrival" (API vẫn trả isNew).
  const renamed = await products.updateMany({ isNew: { $exists: true } }, { $rename: { isNew: "newArrival" } });

  // 2. Sản phẩm tạo khi còn lỗi trên bị thiếu createdAt/updatedAt → lấy thời điểm tạo từ _id.
  const fixed = await products.updateMany({ $or: [{ createdAt: { $exists: false } }, { updatedAt: { $exists: false } }] }, [
    { $set: { createdAt: { $ifNull: ["$createdAt", { $toDate: "$_id" }] }, updatedAt: { $ifNull: ["$updatedAt", { $ifNull: ["$createdAt", { $toDate: "$_id" }] }] } } },
  ], { updatePipeline: true });

  // 3. Bỏ index cũ trên isNew (index mới trên newArrival do Mongoose tạo)
  const indexes = await products.indexes().catch(() => []);
  for (const ix of indexes) if (ix.key && "isNew" in ix.key) await products.dropIndex(ix.name);

  if (renamed.modifiedCount || fixed.modifiedCount) {
    console.log(`🛠  Migration sản phẩm: đổi isNew→newArrival ${renamed.modifiedCount}, bù createdAt/updatedAt ${fixed.modifiedCount}`);
  }

  // Module mới (API.md §8.19–8.21): tồn chung → tồn theo chi nhánh, đơn đã trả → giao dịch, hàng đặt cọc → đợt đặt trước
  const branch = await migrateBranchStock();
  const pay = await migratePayments();
  const pre = await migratePreorders();
  if (branch.split || branch.moves || pay.created || pay.logs || pre.created) {
    console.log(`🛠  Migration: chia ${branch.split} SP vào chi nhánh mặc định, gắn chi nhánh ${branch.moves} phiếu kho, ${pay.created} giao dịch, ${pay.logs} lịch sử webhook, ${pre.created} đợt đặt trước`);
  }
}

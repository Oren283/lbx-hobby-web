// Sửa dữ liệu cũ khi server khởi động. Mỗi bước an toàn khi chạy lại nhiều lần.
import mongoose from "mongoose";

export async function runMigrations() {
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
}

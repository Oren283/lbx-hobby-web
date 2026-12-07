import mongoose from "mongoose";

/** Kho vector của LBX Bot (API.md §6.8). Dựng lại được bất cứ lúc nào từ nội dung gốc. */
const knowledgeSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    sku: String, // chỉ với đoạn về sản phẩm
    text: { type: String, required: true },
    hash: { type: String, required: true }, // đổi nội dung hoặc model → embed lại
    vector: { type: [Number], required: true },
  },
  { collection: "knowledge_chunks" },
);

export const Knowledge = mongoose.model("Knowledge", knowledgeSchema);

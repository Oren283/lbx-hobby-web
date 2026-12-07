import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";

/** Tài liệu do admin viết cho LBX Bot (API.md §2.16). Được chia đoạn và embed khi đồng bộ. */
const schema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    body: { type: String, required: true, maxlength: 20000 },
    enabled: { type: Boolean, default: true },
  },
  { collection: "knowledge_docs", timestamps: true },
);
schema.plugin(toJSONPlugin);

export const KnowledgeDoc = mongoose.model("KnowledgeDoc", schema);

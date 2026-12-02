import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";
import { POST_STATUS } from "../../constants/enums.js";

// API.md §2.7
const postSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    title: { type: String, required: true, trim: true },
    excerpt: { type: String, default: "", trim: true },
    body: { type: [String], default: [] }, // các đoạn văn
    cover: { type: String, default: "" },
    status: { type: String, enum: POST_STATUS, default: "DRAFT" },
    publishAt: { type: Date, default: Date.now }, // SCHEDULED: tự hiện khi tới giờ, không cần cron
    author: { type: String, default: "" },
  },
  { timestamps: true, collection: "posts" },
);

postSchema.index({ status: 1, publishAt: -1 });
postSchema.plugin(toJSONPlugin);

/** Điều kiện "đang hiển thị trên website" (API.md §6.4). */
export const visibleFilter = () => ({ $or: [{ status: "PUBLISHED" }, { status: "SCHEDULED", publishAt: { $lte: new Date() } }] });

export const Post = mongoose.model("Post", postSchema);

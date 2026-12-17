// Index lại ảnh sản phẩm cho tìm bằng ảnh (API.md §2.25): npm run sync:images
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import { syncAll } from "../src/modules/chat/visual/imageIndex.service.js";

await mongoose.connect(env.MONGODB_URI);
const started = Date.now();
try {
  console.log(await syncAll(), `${Date.now() - started} ms`);
} finally {
  await mongoose.disconnect();
}
process.exit(0);

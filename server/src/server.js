// Điểm khởi động: kết nối MongoDB rồi mới mở cổng.
import app from "./app.js";
import { env } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { runMigrations } from "./config/migrations.js";
import { warmUp } from "./modules/chat/visual/embedder.js";
import { ensureIndexed } from "./modules/chat/visual/imageIndex.service.js";

async function main() {
  await connectDB();
  await runMigrations();
  const server = app.listen(env.PORT, () => {
    console.log(`🚀 API: http://localhost:${env.PORT}/api/v1`);
    console.log(`📚 Docs: http://localhost:${env.PORT}/api-docs`);
  });
  // Tìm bằng ảnh: tải model ảnh local và index ảnh sản phẩm trong nền (không chặn khởi động)
  if (env.VISUAL_ENABLED) {
    warmUp();
    ensureIndexed().catch((err) => console.error("Tìm bằng ảnh: index ảnh lỗi:", err.message));
  }

  const shutdown = async (signal) => {
    console.log(`\n${signal} → đang tắt server…`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("❌ Không khởi động được server:", err.message);
  process.exit(1);
});

// Điểm khởi động: kết nối MongoDB rồi mới mở cổng.
import app from "./app.js";
import { env } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";

async function main() {
  await connectDB();
  const server = app.listen(env.PORT, () => {
    console.log(`🚀 API: http://localhost:${env.PORT}/api/v1`);
    console.log(`📚 Docs: http://localhost:${env.PORT}/api-docs`);
  });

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

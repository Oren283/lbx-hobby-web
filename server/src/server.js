// Điểm khởi động: kết nối MongoDB rồi mới mở cổng.
import app from "./app.js";
import { env } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { runMigrations } from "./config/migrations.js";
import { startPaymentJobs } from "./modules/payments/payment.jobs.js";

async function main() {
  await connectDB();
  await runMigrations();
  const stopJobs = startPaymentJobs();
  const server = app.listen(env.PORT, () => {
    console.log(`🚀 API: http://localhost:${env.PORT}/api/v1`);
    console.log(`📚 Docs: http://localhost:${env.PORT}/api-docs`);
  });

  const shutdown = async (signal) => {
    console.log(`\n${signal} → đang tắt server…`);
    stopJobs();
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

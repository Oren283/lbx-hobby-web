// Job nền: hủy đơn hết hạn thanh toán + đối soát với SePay. Chỉ khởi động từ server.js (không chạy trong test).
import { expireUnpaidOrders } from "./payment.service.js";
import { reconcile, reconciliationEnabled } from "./payment.reconciliation.js";
import { env } from "../../config/env.js";

const MIN = 60_000;

/** Lỗi của job chỉ ghi tên lỗi (không in body / token). Job lỗi không làm sập server, lần sau chạy lại. */
const safe = (name, fn) => async () => {
  try {
    await fn();
  } catch (err) {
    console.error(`[payments] ${name} lỗi: ${err.message}`);
  }
};

export function startPaymentJobs() {
  const timers = [];
  if (env.PAYMENT_EXPIRE_MIN) {
    timers.push(
      setInterval(
        safe("hết hạn", async () => {
          const codes = await expireUnpaidOrders();
          if (codes.length) console.log(`[payments] đã hủy ${codes.length} đơn hết hạn thanh toán: ${codes.join(", ")}`);
        }),
        env.PAYMENT_JOB_MIN * MIN,
      ),
    );
  }
  if (reconciliationEnabled()) {
    timers.push(
      setInterval(
        safe("đối soát", async () => {
          const r = await reconcile();
          if (r.matched || r.ignored) console.log(`[payments] đối soát: ${r.fetched} giao dịch mới, ${r.matched} khớp, ${r.ignored} không khớp`);
        }),
        env.SEPAY_RECONCILE_MIN * MIN,
      ),
    );
  }
  for (const t of timers) t.unref();
  console.log(`💳 Thanh toán: hết hạn ${env.PAYMENT_EXPIRE_MIN || "tắt"} phút · đối soát ${reconciliationEnabled() ? `mỗi ${env.SEPAY_RECONCILE_MIN} phút` : "tắt (chưa có SEPAY_API_TOKEN)"}`);
  return () => timers.forEach(clearInterval);
}

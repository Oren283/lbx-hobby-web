// Giả lập SePay gửi webhook "tiền vào" cho một đơn, để thử luồng thanh toán trên máy (chỉ dev).
// Ký payload giống hệt SePay (HMAC-SHA256 của "{timestamp}.{raw body}" bằng SEPAY_WEBHOOK_SECRET trong .env)
// rồi POST vào server đang chạy. Không in secret.
//
//   npm run sepay:simulate -- WEB13540              chuyển đúng tổng đơn
//   npm run sepay:simulate -- WEB13540 100000       chuyển số tiền khác (thử sai tiền)
//   npm run sepay:simulate -- WEB13540 --id 555     gửi lại đúng giao dịch #555 (thử chống trùng)
//
// Thử với SePay thật thì dùng Test mode + `sepay webhook listen` (xem README).
import "dotenv/config";
import crypto from "node:crypto";
import mongoose from "mongoose";

const args = process.argv.slice(2);
const code = args.find((a) => !a.startsWith("--") && !/^\d+$/.test(a))?.toUpperCase();
const amountArg = args.find((a, i) => /^\d+$/.test(a) && args[i - 1] !== "--id");
const idArg = args[args.indexOf("--id") + 1];

if (process.env.NODE_ENV === "production") {
  console.error("Không chạy giả lập trên production.");
  process.exit(1);
}
if (!code) {
  console.error("Cách dùng: npm run sepay:simulate -- <MÃ ĐƠN> [số tiền] [--id <số>]");
  process.exit(1);
}
const secret = process.env.SEPAY_WEBHOOK_SECRET;
if (!secret) {
  console.error("Chưa có SEPAY_WEBHOOK_SECRET trong server/.env (server sẽ từ chối mọi webhook). Đặt một chuỗi bất kỳ để thử trên máy, rồi khởi động lại server.");
  process.exit(1);
}

// Lấy tổng đơn từ DB khi không truyền số tiền
let amount = amountArg ? Number(amountArg) : undefined;
if (amount === undefined) {
  await mongoose.connect(process.env.MONGODB_URI);
  const order = await mongoose.connection.collection("orders").findOne({ code }, { projection: { total: 1, paid: 1, payment: 1, ship: 1 } });
  await mongoose.disconnect();
  if (!order) {
    console.error(`Không có đơn ${code} trong DB.`);
    process.exit(1);
  }
  amount = order.total;
  console.log(`Đơn ${code}: tổng ${amount.toLocaleString("vi-VN")}₫, thanh toán ${order.payment}, trạng thái ${order.paid} / ${order.ship}`);
}

const now = new Date();
const vn = new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 19).replace("T", " ");
const payload = {
  id: idArg ? Number(idArg) : Math.floor(Date.now() / 1000) * 10 + Math.floor(Math.random() * 10),
  gateway: "Simulator",
  transactionDate: vn,
  accountNumber: process.env.VIETQR_ACCOUNT ?? "",
  subAccount: "",
  code,
  content: `${code} chuyen khoan`,
  transferType: "in",
  transferAmount: amount,
  accumulated: 0,
  referenceCode: `SIM${Date.now()}`,
  description: "",
};
const body = JSON.stringify(payload);
const ts = String(Math.floor(Date.now() / 1000));
const signature = "sha256=" + crypto.createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
const url = `http://localhost:${process.env.PORT ?? 4000}/api/v1/webhooks/sepay`;

try {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-SePay-Timestamp": ts, "X-SePay-Signature": signature },
    body,
  });
  const text = await res.text();
  console.log(`Giao dịch #${payload.id}: ${amount.toLocaleString("vi-VN")}₫ → HTTP ${res.status} ${text}`);
  if (res.status === 401) console.log("401: server đang chạy với secret khác (sửa .env xong phải khởi động lại server).");
  else if (text.includes('"success":true')) console.log("✔ Giao dịch khớp đơn. Đơn vẫn Chờ thanh toán: vào admin bấm Xác nhận đã thanh toán.");
  else if (text.includes('"success":false')) console.log("✖ Giao dịch không khớp đơn (xem lý do trong lịch sử đơn ở admin / chuông thông báo).");
} catch (e) {
  console.error(`Không gọi được ${url}: ${e.message}. Server có đang chạy không?`);
  process.exit(1);
}

// Đọc .env và kiểm tra bằng zod: thiếu/sai biến môi trường thì dừng ngay khi khởi động.
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ quiet: true });

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1),
  CORS_ORIGINS: z.string().default("http://localhost:3000,http://localhost:3001"),

  JWT_CUSTOMER_SECRET: z.string().min(32, "JWT_CUSTOMER_SECRET cần ít nhất 32 ký tự"),
  JWT_STAFF_SECRET: z.string().min(32, "JWT_STAFF_SECRET cần ít nhất 32 ký tự"),
  ACCESS_TOKEN_TTL: z.string().default("15m"),
  CUSTOMER_REFRESH_DAYS: z.coerce.number().positive().default(30),
  STAFF_REFRESH_HOURS: z.coerce.number().positive().default(12),

  CLOUDINARY_CLOUD_NAME: z.string().optional().default(""),
  CLOUDINARY_API_KEY: z.string().optional().default(""),
  CLOUDINARY_API_SECRET: z.string().optional().default(""),
  CLOUDINARY_FOLDER: z.string().default("lbx-hobby"),
  // Storefront làm mới cache ngay khi admin đổi dữ liệu (client/app/api/revalidate). Trống REVALIDATE_SECRET = tắt.
  STOREFRONT_REVALIDATE_URL: z.string().url().default("http://localhost:3000/api/revalidate"),
  REVALIDATE_SECRET: z.string().optional().default(""),

  // Đăng nhập Google qua Firebase Auth (storefront). Trống = tắt POST /auth/google.
  FIREBASE_PROJECT_ID: z.string().optional().default(""),

  // Không có Cloudinary (chỉ dev/test): ảnh lưu ra đĩa và phục vụ tại {PUBLIC_URL}/uploads/...
  PUBLIC_URL: z.string().url().optional(),
  UPLOAD_DIR: z.string().default("uploads"),

  SMTP_HOST: z.string().optional().default(""),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional().default(""),
  SMTP_PASS: z.string().optional().default(""),
  MAIL_FROM: z.string().default("LBX HOBBY <no-reply@lbxhobby.vn>"),
  // Email shop nhận thông báo có đơn mới (API.md §8.22). Trống = dùng SMTP_USER.
  SHOP_EMAIL: z.union([z.literal(""), z.email()]).optional().default(""),

  // Chat AI (API.md §6.8, §7.16). Trống key = chat trả 503 AI_UNAVAILABLE.
  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_MODEL: z.string().default("gemini-3.6-flash"),

  GEMINI_EMBED_MODEL: z.string().default("gemini-embedding-001"), // RAG của LBX Bot
  // Đơn giá Gemini (USD / 1 triệu token) để Trợ lý admin ước tính chi phí; 0 = không ước tính
  GEMINI_PRICE_IN_USD: z.coerce.number().min(0).default(0),
  GEMINI_PRICE_OUT_USD: z.coerce.number().min(0).default(0),
  USD_VND: z.coerce.number().min(0).default(25_500),
  // RAG (API.md §6.8): atlas = $vectorSearch, memory = cosine trong Node, auto = atlas khi MONGODB_URI là mongodb+srv://
  RAG_SEARCH: z.enum(["auto", "atlas", "memory"]).default("auto"),
  RAG_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.65), // cosine tối thiểu để đoạn được đưa vào prompt
  RAG_TOP_K: z.coerce.number().int().min(1).max(10).default(5),
  // Tìm sản phẩm bằng ảnh (API.md §6.8): model ảnh mã nguồn mở chạy local (Transformers.js/ONNX), lưu ở VISUAL_MODEL_DIR.
  // VISUAL_ENABLED=false = bỏ embedding local, dùng đường dự phòng (Gemini so ≤ 10 ứng viên theo tên / OCR).
  VISUAL_ENABLED: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  VISUAL_MODEL: z.string().default("Xenova/siglip-base-patch16-224"),
  VISUAL_MODEL_DIR: z.string().default("models"),
  VISUAL_DAILY_PER_IP: z.coerce.number().int().min(0).default(30), // 0 = không giới hạn
  // Ngưỡng độ tin cậy (0–1), hiệu chỉnh bằng npm run eval:visual
  VISUAL_MATCH: z.coerce.number().min(0).max(1).default(0.7), // eval 12/2026: ≥ 0,65 không nhận sai, chừa biên
  VISUAL_SIMILAR: z.coerce.number().min(0).max(1).default(0.45),
  // Độ phân giải Gemini đọc ảnh khi xác minh: LOW / MEDIUM / HIGH (cao hơn = nhiều token hơn)
  VISUAL_MEDIA_RESOLUTION: z.enum(["LOW", "MEDIUM", "HIGH"]).default("LOW"), // eval: LOW ~3.100 token, độ chính xác như HIGH (~10.000)

  // Đơn hàng (API.md §8.1, §8.4)
  SHIPPING_FEE_INNER: z.coerce.number().int().min(0).default(29000),
  SHIPPING_FEE_OUTER: z.coerce.number().int().min(0).default(39000),
  // Giao dịch thanh toán (API.md §8.19): VietQR chờ chuyển khoản bao lâu thì hết hạn
  PAYMENT_EXPIRE_HOURS: z.coerce.number().positive().default(24),
  COD_AUTO_PAID: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  // Đổi trả (API.md §8.23): số ngày kể từ khi giao xong khách còn được yêu cầu đổi trả
  RETURN_WINDOW_DAYS: z.coerce.number().int().positive().default(30),

  // VietQR (API.md §6.5, §6.7)
  VIETQR_BIN: z.string().default("970407"),
  VIETQR_ACCOUNT: z.string().default("19036000000000"),
  VIETQR_ACCOUNT_NAME: z.string().default("LBX HOBBY"),
  VIETQR_WEBHOOK_SECRET: z.string().optional().default(""),

  // VNPay (API.md §6.5, §6.7, §8.15). Trống TMN_CODE hoặc HASH_SECRET = tắt thanh toán VNPay.
  VNPAY_TMN_CODE: z.string().optional().default(""),
  VNPAY_HASH_SECRET: z.string().optional().default(""),
  VNPAY_URL: z.string().url().default("https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html"),
  // Trang storefront VNPay trả khách về; server nối thêm "/{mã đơn}"
  VNPAY_RETURN_URL: z.string().url().default("http://localhost:3000/dat-hang-thanh-cong"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("❌ Biến môi trường không hợp lệ:");
  for (const i of parsed.error.issues) console.error(`  - ${i.path.join(".")}: ${i.message}`);
  process.exit(1);
}

const e = parsed.data;
export const env = {
  ...e,
  isProd: e.NODE_ENV === "production",
  isTest: e.NODE_ENV === "test",
  corsOrigins: e.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
  publicUrl: (e.PUBLIC_URL ?? `http://localhost:${e.PORT}`).replace(/\/$/, ""),
};

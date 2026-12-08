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

  // Chat AI (API.md §6.8, §7.16). Trống key = chat trả 503 AI_UNAVAILABLE.
  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_MODEL: z.string().default("gemini-3.6-flash"),

  GEMINI_EMBED_MODEL: z.string().default("gemini-embedding-001"), // RAG của LBX Bot
  // RAG (API.md §6.8): atlas = $vectorSearch, memory = cosine trong Node, auto = atlas khi MONGODB_URI là mongodb+srv://
  RAG_SEARCH: z.enum(["auto", "atlas", "memory"]).default("auto"),
  RAG_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.65), // cosine tối thiểu để đoạn được đưa vào prompt
  RAG_TOP_K: z.coerce.number().int().min(1).max(10).default(5),

  // Đơn hàng (API.md §8.1, §8.4)
  SHIPPING_FEE_INNER: z.coerce.number().int().min(0).default(29000),
  SHIPPING_FEE_OUTER: z.coerce.number().int().min(0).default(39000),
  COD_AUTO_PAID: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),

  // VietQR (API.md §6.5, §6.7)
  VIETQR_BIN: z.string().default("970407"),
  VIETQR_ACCOUNT: z.string().default("19036000000000"),
  VIETQR_ACCOUNT_NAME: z.string().default("LBX HOBBY"),
  // Tên cửa hàng in trên ảnh QR (tham số store của vietqr.app). Trống = không in.
  VIETQR_STORE: z.string().optional().default("LBXHOBBY"),
  // SePay webhook (API.md §6.7): secret HMAC-SHA256 của webhook trên my.sepay.vn. Trống = từ chối mọi webhook.
  SEPAY_WEBHOOK_SECRET: z.string().optional().default(""),
  // Tài khoản / VA nhận tiền khác ngoài VIETQR_ACCOUNT (phân cách bằng dấu phẩy)
  SEPAY_ACCOUNTS: z.string().optional().default(""),
  // Hết hạn thanh toán: đơn VietQR chưa nhận tiền sau ngần này phút thì tự hủy (0 = không hết hạn)
  PAYMENT_EXPIRE_MIN: z.coerce.number().int().min(0).default(30),
  // Đối soát chủ động qua SePay API v2 (GET /transactions). Token trống = tắt đối soát. Sandbox: https://userapi-sandbox.sepay.vn/v2
  SEPAY_API_TOKEN: z.string().optional().default(""),
  SEPAY_API_BASE: z.string().url().default("https://userapi.sepay.vn/v2"),
  // Chu kỳ chạy job nền (hết hạn + đối soát), phút. Job tự tắt khi NODE_ENV=test
  PAYMENT_JOB_MIN: z.coerce.number().int().min(1).default(5),
  SEPAY_RECONCILE_MIN: z.coerce.number().int().min(1).default(15),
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

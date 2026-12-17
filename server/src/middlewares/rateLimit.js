import { rateLimit } from "express-rate-limit";
import { ApiError } from "../utils/ApiError.js";
import { env } from "../config/env.js";

// API.md §1.7: quá giới hạn → 429 RATE_LIMITED kèm header Retry-After.
const make = (windowMs, limit) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: () => env.isTest,
    handler: (_req, _res, next) => next(new ApiError("RATE_LIMITED")),
  });

/** Toàn bộ API: chống spam chung */
export const globalLimiter = make(15 * 60 * 1000, 1000);
/** Đăng nhập / đăng ký: chống dò mật khẩu */
export const authLimiter = make(15 * 60 * 1000, 20);
/** Đặt hàng, báo giá, gửi đánh giá */
export const writeLimiter = make(60 * 1000, 30);
/** Tra cứu đơn của khách vãng lai (mã đơn + SĐT/email): chống dò */
export const lookupLimiter = make(15 * 60 * 1000, 10);
/** Chat AI: mỗi câu hỏi tốn hạn mức Gemini */
export const chatLimiter = make(60 * 1000, 15);

// Khởi tạo Express app (không listen) để server.js và test (supertest) dùng chung.
import express from "express";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import cookieParser from "cookie-parser";
import morgan from "morgan";
import swaggerUi from "swagger-ui-express";
import { z } from "zod";

import { env } from "./config/env.js";
import { swaggerSpec } from "./config/swagger.js";
import { requestId } from "./middlewares/requestId.js";
import { globalLimiter } from "./middlewares/rateLimit.js";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler.js";
import routes from "./routes/index.js";
import { uploadRoot, usesLocalUploads } from "./config/storage.js";

// Thông báo lỗi validate mặc định bằng tiếng Việt
z.config(z.locales.vi());

export function createApp() {
  const app = express();

  app.set("trust proxy", 1); // đứng sau reverse proxy (nginx, Render…) để lấy đúng IP cho rate limit
  app.disable("x-powered-by");

  app.use(requestId);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || env.corsOrigins.includes(origin)),
      credentials: true, // gửi kèm cookie refresh token
      exposedHeaders: ["X-Request-Id", "Retry-After"],
    }),
  );
  app.use(compression());
  // Giữ raw body để webhook xác thực chữ ký HMAC (API.md §6.7)
  app.use(express.json({ limit: "1mb", verify: (req, _res, buf) => (req.rawBody = buf) }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  if (!env.isTest) app.use(morgan(env.isProd ? "combined" : "dev"));

  // Tài liệu API: http://localhost:4000/api-docs
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec, { customSiteTitle: "LBX HOBBY API" }));
  app.get("/api-docs.json", (_req, res) => res.json(swaggerSpec));

  // Ảnh tải lên khi chưa có Cloudinary (dev). Cho phép trang ở origin khác (client :3000, admin :3001) nhúng ảnh:
  // helmet mặc định Cross-Origin-Resource-Policy: same-origin sẽ chặn thẻ <img> từ origin khác.
  if (usesLocalUploads()) {
    app.use(
      "/uploads",
      (_req, res, next) => {
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        next();
      },
      express.static(uploadRoot, { index: false, dotfiles: "deny", maxAge: "30d", immutable: true }),
    );
  }

  app.use("/api/v1", globalLimiter, routes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

export default createApp();

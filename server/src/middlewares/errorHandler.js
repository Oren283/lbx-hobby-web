import { ZodError } from "zod";
import mongoose from "mongoose";
import multer from "multer";
import { ApiError } from "../utils/ApiError.js";
import { env } from "../config/env.js";

export function notFoundHandler(req, _res, next) {
  next(new ApiError("NOT_FOUND", `Không tìm thấy đường dẫn ${req.method} ${req.originalUrl}.`));
}

/** Chuyển mọi loại lỗi về ApiError (API.md §5). */
function normalize(err) {
  if (err instanceof ApiError) return err;

  if (err instanceof ZodError) {
    const fields = {};
    for (const i of err.issues) {
      const path = i.path.reduce((acc, p) => (typeof p === "number" ? `${acc}[${p}]` : acc ? `${acc}.${String(p)}` : String(p)), "");
      fields[path || "_"] ??= i.message;
    }
    return new ApiError("VALIDATION_ERROR", undefined, { fields });
  }

  // JSON hỏng
  if (err.type === "entity.parse.failed") return new ApiError("BAD_REQUEST", "JSON không hợp lệ.");
  if (err.type === "entity.too.large") return new ApiError("PAYLOAD_TOO_LARGE", "Dữ liệu gửi lên quá lớn.");

  if (err instanceof mongoose.Error.VersionError) return new ApiError("VERSION_CONFLICT");
  if (err instanceof mongoose.Error.CastError) return new ApiError("BAD_REQUEST", "Mã định danh không hợp lệ.");
  if (err instanceof mongoose.Error.ValidationError) {
    const fields = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
    return new ApiError("VALIDATION_ERROR", undefined, { fields });
  }
  // Trùng unique index
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue ?? err.keyPattern ?? {})[0];
    return new ApiError("CONFLICT", field ? `Giá trị "${field}" đã tồn tại.` : undefined, field ? { fields: { [field]: "Đã tồn tại." } } : undefined);
  }

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") return new ApiError("PAYLOAD_TOO_LARGE", "Ảnh tối đa 5 MB.");
    return new ApiError("VALIDATION_ERROR", "Tệp tải lên không hợp lệ.", { fields: { [err.field || "file"]: err.message } });
  }

  return null;
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  const apiErr = normalize(err) ?? new ApiError("INTERNAL");

  // Không lộ stack ra ngoài; chỉ log phía server kèm requestId.
  if (apiErr.status >= 500 && !env.isTest) {
    console.error(`[${req.id}] ${req.method} ${req.originalUrl}`, err);
  }
  if (apiErr.code === "RATE_LIMITED" && !res.get("Retry-After")) res.set("Retry-After", "60");

  res.status(apiErr.status).json({
    error: { code: apiErr.code, message: apiErr.message, ...(apiErr.details ? { details: apiErr.details } : {}) },
  });
}

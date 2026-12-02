import multer from "multer";
import { ApiError } from "../utils/ApiError.js";

// API.md §7.5: jpg/png/webp ≤ 5 MB. Giữ file trong RAM rồi đẩy thẳng lên Cloudinary.
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

export const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) =>
    ALLOWED.includes(file.mimetype)
      ? cb(null, true)
      : cb(new ApiError("VALIDATION_ERROR", "Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.", { fields: { file: "Định dạng không hỗ trợ." } })),
});

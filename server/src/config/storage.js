// Lưu ảnh tải lên (API.md §7.5). Có Cloudinary → đẩy lên Cloudinary (CDN, dùng cho production).
// Không có Cloudinary (dev/test) → ghi ra đĩa {UPLOAD_DIR}/YYYY-MM/<ngẫu nhiên>.<đuôi>, phục vụ tại {PUBLIC_URL}/uploads.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { env } from "./env.js";
import { cloudinaryEnabled, uploadBuffer } from "./cloudinary.js";
import { ApiError } from "../utils/ApiError.js";

export const uploadRoot = path.resolve(env.UPLOAD_DIR);

/**
 * Nhận dạng ảnh theo NỘI DUNG (magic bytes), không tin mimetype / đuôi file trình duyệt gửi.
 * @returns {"jpg" | "png" | "webp" | null}
 */
export function sniffImage(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

/** @returns {Promise<{ url: string, width?: number, height?: number }>} */
export async function saveImage(buffer) {
  const ext = sniffImage(buffer);
  if (!ext) throw new ApiError("VALIDATION_ERROR", "Tệp không phải ảnh JPG, PNG hoặc WEBP hợp lệ.", { fields: { file: "Nội dung không phải ảnh." } });

  if (cloudinaryEnabled) {
    try {
      const r = await uploadBuffer(buffer);
      return { url: r.secure_url, width: r.width, height: r.height };
    } catch (e) {
      // Thường là sai cấu hình (cloud name / API key / secret) hoặc mất mạng: ghi chi tiết cho dev, báo rõ cho nhân viên
      const err = e?.error ?? e;
      console.error(`[upload] Cloudinary lỗi ${err?.http_code ?? ""}: ${err?.message ?? e}`);
      const auth = err?.http_code === 401 || err?.http_code === 403;
      throw new ApiError(
        "INTERNAL",
        auth
          ? "Không tải được ảnh lên Cloudinary: sai cấu hình tài khoản (CLOUDINARY_CLOUD_NAME / API key / secret trong server/.env)."
          : "Không tải được ảnh lên Cloudinary, vui lòng thử lại sau.",
      );
    }
  }
  // Đĩa local không bền và không nhân bản giữa nhiều máy chủ → không dùng cho production
  if (env.isProd) throw new ApiError("INTERNAL", "Chưa cấu hình Cloudinary trên server.");

  const month = new Date().toISOString().slice(0, 7);
  const name = `${crypto.randomBytes(12).toString("hex")}.${ext}`;
  await fs.mkdir(path.join(uploadRoot, month), { recursive: true });
  await fs.writeFile(path.join(uploadRoot, month, name), buffer);
  return { url: `${env.publicUrl}/uploads/${month}/${name}` };
}

export const usesLocalUploads = () => !cloudinaryEnabled && !env.isProd;

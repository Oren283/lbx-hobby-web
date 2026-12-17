// Tiền xử lý ảnh cho tìm sản phẩm bằng ảnh (API.md §6.8 bước 1): giải mã có giới hạn điểm ảnh, xoay theo EXIF,
// lót nền trắng, cắt viền trơn, thu nhỏ. Trả các "góc nhìn" (toàn ảnh, cắt giữa 80%) dạng RGB thô cho model ảnh,
// và một JPEG nhỏ cho Gemini xác minh. Không ghi gì ra đĩa.
import sharp from "sharp";
import { ApiError } from "../../../utils/ApiError.js";

/** Giới hạn điểm ảnh khi giải mã (chống ảnh "bom" giải nén). */
export const MAX_PIXELS = 40_000_000;
const VIEW = 320; // cạnh dài của ảnh đưa vào model (processor tự đưa về 224)

const base = (buf) => sharp(buf, { limitInputPixels: MAX_PIXELS, failOn: "error" }).rotate().flatten({ background: "#ffffff" });

/** Bỏ viền trơn quanh vật (nền studio / khung ảnh chụp màn hình); ảnh trơn hoàn toàn thì giữ nguyên. */
async function trimmed(buf) {
  const png = await base(buf).png().toBuffer();
  try {
    const out = await sharp(png).trim({ threshold: 18 }).png().toBuffer({ resolveWithObject: true });
    // Cắt quá tay (còn < 25% cạnh) thì không tin, dùng ảnh gốc
    const meta = await sharp(png).metadata();
    return out.info.width >= meta.width * 0.25 && out.info.height >= meta.height * 0.25 ? out.data : png;
  } catch {
    return png;
  }
}

async function raw(img) {
  const { data, info } = await img.resize(VIEW, VIEW, { fit: "inside", withoutEnlargement: false }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
}

/**
 * @param {Buffer} buf ảnh gốc
 * @param {{ crops?: boolean }} [opts] crops = thêm góc nhìn cắt giữa (dùng cho ảnh khách, không cần cho ảnh sản phẩm)
 * @returns {Promise<{ views: { data: Uint8Array, width: number, height: number }[], jpeg: Buffer }>}
 */
export async function preprocess(buf, { crops = false } = {}) {
  let png;
  try {
    const meta = await sharp(buf, { limitInputPixels: MAX_PIXELS }).metadata();
    if (!meta.width || !meta.height) throw new Error("không có kích thước");
    if (meta.width < 32 || meta.height < 32) throw new ApiError("VALIDATION_ERROR", "Ảnh quá nhỏ.", { fields: { image: "Ảnh quá nhỏ." } });
    png = await trimmed(buf);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError("VALIDATION_ERROR", "Không đọc được ảnh.", { fields: { image: "Không đọc được ảnh." } });
  }
  const views = [await raw(sharp(png))];
  if (crops) {
    const m = await sharp(png).metadata();
    const w = Math.min(m.width, Math.max(32, Math.round(m.width * 0.8)));
    const h = Math.min(m.height, Math.max(32, Math.round(m.height * 0.8)));
    views.push(await raw(sharp(png).extract({ left: Math.floor((m.width - w) / 2), top: Math.floor((m.height - h) / 2), width: w, height: h })));
  }
  const jpeg = await sharp(png).resize(512, 512, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  return { views, jpeg };
}

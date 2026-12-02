import { Router } from "express";
import { requireStaff, requirePage } from "../../middlewares/auth.js";
import { uploadImage } from "../../middlewares/upload.js";
import { saveImage } from "../../config/storage.js";
import { ApiError } from "../../utils/ApiError.js";
import { created } from "../../utils/response.js";

// Mount tại /admin/uploads (API.md §7.5)
const router = Router();

/**
 * @openapi
 * /admin/uploads:
 *   post:
 *     tags: [Admin · Upload]
 *     security: [{ bearerAuth: [] }]
 *     summary: Upload 1 ảnh (jpg/png/webp ≤ 5 MB, kiểm tra theo nội dung file). Cloudinary, hoặc đĩa local khi dev
 *     requestBody:
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file: { type: string, format: binary }
 *     responses:
 *       201: { description: "{ data: { url, width?, height? } }" }
 *       400: { description: VALIDATION_ERROR (không phải ảnh) }
 *       413: { description: PAYLOAD_TOO_LARGE (> 5 MB) }
 */
router.post("/", requireStaff, requirePage("products", "categories", "news"), uploadImage.single("file"), async (req, res) => {
  if (!req.file) throw new ApiError("VALIDATION_ERROR", "Vui lòng chọn ảnh.", { fields: { file: "Bắt buộc." } });
  created(res, await saveImage(req.file.buffer));
});

export default router;

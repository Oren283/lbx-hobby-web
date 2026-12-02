import { Router } from "express";
import { z } from "zod";
import { requireCustomer } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { updateProfileBody, changePasswordBody } from "../auth/auth.validation.js";
import * as ctrl from "./me.controller.js";

// Mount tại /me. Mọi route cần token khách hàng.
const router = Router();
router.use(requireCustomer);

/**
 * @openapi
 * /me:
 *   get:
 *     tags: [Tài khoản (khách hàng)]
 *     security: [{ bearerAuth: [] }]
 *     summary: Thông tin khách hàng đang đăng nhập
 *     responses:
 *       200: { description: "{ data: { id, name, email, phone? } }" }
 *   patch:
 *     tags: [Tài khoản (khách hàng)]
 *     security: [{ bearerAuth: [] }]
 *     summary: Cập nhật tên / số điện thoại
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { name: { type: string }, phone: { type: string } } }
 *     responses:
 *       200: { description: "{ data: User }" }
 */
router.get("/", ctrl.getMe);
router.patch("/", validate({ body: updateProfileBody }), ctrl.updateMe);

/**
 * @openapi
 * /me/password:
 *   patch:
 *     tags: [Tài khoản (khách hàng)]
 *     security: [{ bearerAuth: [] }]
 *     summary: Đổi mật khẩu (đăng xuất các phiên khác)
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { currentPassword: { type: string }, newPassword: { type: string } } }
 *     responses:
 *       204: { description: No Content }
 *       401: { description: INVALID_CREDENTIALS }
 */
router.patch("/password", validate({ body: changePasswordBody }), ctrl.changePassword);

const skuParams = z.object({ sku: z.string().trim().toUpperCase().min(1).max(40) });

/**
 * @openapi
 * /me/wishlist:
 *   get:
 *     tags: [Tài khoản (khách hàng)]
 *     security: [{ bearerAuth: [] }]
 *     summary: Sản phẩm yêu thích (mới thêm trước)
 *     responses:
 *       200: { description: "{ data: ProductPublic[] }" }
 * /me/wishlist/{sku}:
 *   put:
 *     tags: [Tài khoản (khách hàng)]
 *     security: [{ bearerAuth: [] }]
 *     summary: Thêm vào yêu thích (gọi lại nhiều lần vẫn vậy)
 *     parameters: [{ in: path, name: sku, required: true, schema: { type: string } }]
 *     responses:
 *       204: { description: No Content }
 *       404: { description: NOT_FOUND }
 *   delete:
 *     tags: [Tài khoản (khách hàng)]
 *     security: [{ bearerAuth: [] }]
 *     summary: Bỏ khỏi yêu thích
 *     parameters: [{ in: path, name: sku, required: true, schema: { type: string } }]
 *     responses:
 *       204: { description: No Content }
 */
router.get("/wishlist", ctrl.getWishlist);
router.put("/wishlist/:sku", validate({ params: skuParams }), ctrl.addWish);
router.delete("/wishlist/:sku", validate({ params: skuParams }), ctrl.removeWish);

export default router;

import { Router } from "express";
import { requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { idParams, createBody, updateBody } from "./category.validation.js";
import * as ctrl from "./category.controller.js";

/* ───── Storefront: mount tại /categories ───── */
export const publicRouter = Router();

/**
 * @openapi
 * /categories:
 *   get:
 *     tags: [Danh mục]
 *     summary: Danh mục đang hiển thị (danh sách phẳng, UI tự dựng cây từ parent)
 *     responses:
 *       200: { description: "{ data: [{ id, slug, name, parent?, showInMenu, showOnHome }] }" }
 */
publicRouter.get("/", ctrl.listPublic);

/* ───── Admin: mount tại /admin/categories ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("categories"));

/**
 * @openapi
 * /admin/categories:
 *   get:
 *     tags: [Admin · Danh mục]
 *     security: [{ bearerAuth: [] }]
 *     summary: Tất cả danh mục kèm productCount
 *     responses:
 *       200: { description: OK }
 *   post:
 *     tags: [Admin · Danh mục]
 *     security: [{ bearerAuth: [] }]
 *     summary: Thêm danh mục
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               slug: { type: string }
 *               parent: { type: string, nullable: true }
 *               visible: { type: boolean }
 *               showInMenu: { type: boolean }
               showOnHome: { type: boolean }
 *               sortOrder: { type: integer }
 *     responses:
 *       201: { description: Created }
 *       409: { description: CONFLICT }
 * /admin/categories/{id}:
 *   patch:
 *     tags: [Admin · Danh mục]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     summary: Sửa danh mục (kể cả bật/tắt visible, showInMenu, showOnHome)
 *     responses:
 *       200: { description: OK }
 *   delete:
 *     tags: [Admin · Danh mục]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     summary: Xóa danh mục
 *     responses:
 *       204: { description: No Content }
 *       409: { description: IN_USE }
 */
adminRouter.get("/", ctrl.listAdmin);
adminRouter.post("/", validate({ body: createBody }), ctrl.create);
adminRouter.patch("/:id", validate({ params: idParams, body: updateBody }), ctrl.update);
adminRouter.delete("/:id", validate({ params: idParams }), ctrl.remove);

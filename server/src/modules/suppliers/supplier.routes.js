import { Router } from "express";
import { requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import * as v from "./supplier.validation.js";
import * as ctrl from "./supplier.controller.js";

/* ───── Admin: mount tại /admin/suppliers (API.md §7.8) ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("suppliers"));

/**
 * @openapi
 * /admin/suppliers:
 *   get:
 *     tags: [Admin · Nhà cung cấp]
 *     security: [{ bearerAuth: [] }]
 *     summary: Danh sách nhà cung cấp kèm importCount
 *     parameters:
 *       - { in: query, name: q, schema: { type: string } }
 *       - { in: query, name: status, schema: { type: string }, description: "ACTIVE,INACTIVE" }
 *     responses:
 *       200: { description: OK }
 *   post:
 *     tags: [Admin · Nhà cung cấp]
 *     security: [{ bearerAuth: [] }]
 *     summary: Thêm nhà cung cấp (bỏ trống code → tự sinh NCC004…)
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               code: { type: string }
 *               name: { type: string }
 *               contact: { type: string }
 *               phone: { type: string }
 *               email: { type: string }
 *               address: { type: string }
 *               status: { type: string, enum: [ACTIVE, INACTIVE] }
 *     responses:
 *       201: { description: Created }
 *       409: { description: CONFLICT }
 * /admin/suppliers/{id}:
 *   patch:
 *     tags: [Admin · Nhà cung cấp]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 *   delete:
 *     tags: [Admin · Nhà cung cấp]
 *     security: [{ bearerAuth: [] }]
 *     summary: Xóa (đã có phiếu nhập → ngừng hợp tác)
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: "{ data: { result: deleted | deactivated } }" }
 */
adminRouter.get("/", validate({ query: v.listQuery }), ctrl.list);
adminRouter.post("/", validate({ body: v.createBody }), ctrl.create);
adminRouter.patch("/:id", validate({ params: v.idParams, body: v.updateBody }), ctrl.update);
adminRouter.delete("/:id", validate({ params: v.idParams }), ctrl.remove);

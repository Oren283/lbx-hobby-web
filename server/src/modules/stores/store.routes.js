import { Router } from "express";
import { requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { ok, created, noContent } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";
import * as v from "./store.validation.js";
import * as service from "./store.service.js";

/* ───── Storefront: mount tại /stores (API.md §6.4) ───── */
export const publicRouter = Router();

/**
 * @openapi
 * /stores:
 *   get:
 *     tags: [Cửa hàng]
 *     summary: Danh sách chi nhánh (sắp theo tỉnh, rồi tên)
 *     responses:
 *       200: { description: "{ data: Store[] }" }
 */
publicRouter.get("/", async (_req, res) => ok(res, await service.list()));

/* ───── Admin: mount tại /admin/stores (API.md §7.12) ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("stores"));
const T = "Cửa hàng"; // chuỗi audit giống admin/app/(panel)/cua-hang/page.tsx

/**
 * @openapi
 * /admin/stores:
 *   get:
 *     tags: [Admin · Cửa hàng]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: OK }
 *   post:
 *     tags: [Admin · Cửa hàng]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               province: { type: string }
 *               address: { type: string }
 *               phone: { type: string }
 *               mapQuery: { type: string }
 *               status: { type: string, enum: [OPEN, CLOSED] }
 *     responses:
 *       201: { description: Created }
 * /admin/stores/{id}:
 *   patch:
 *     tags: [Admin · Cửa hàng]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 *   delete:
 *     tags: [Admin · Cửa hàng]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses:
 *       204: { description: No Content }
 *       409: { description: IN_USE }
 */
adminRouter.get("/", async (_req, res) => ok(res, await service.list()));
adminRouter.post("/", validate({ body: v.createBody }), async (req, res) => {
  const s = await service.create(req.body);
  await audit(req, "Thêm cửa hàng", T, s.name);
  created(res, s.toJSON());
});
adminRouter.patch("/:id", validate({ params: v.idParams, body: v.updateBody }), async (req, res) => {
  const s = await service.update(req.params.id, req.body);
  await audit(req, "Cập nhật cửa hàng", T, s.name);
  ok(res, s.toJSON());
});
adminRouter.delete("/:id", validate({ params: v.idParams }), async (req, res) => {
  const s = await service.remove(req.params.id);
  await audit(req, "Xóa cửa hàng", T, s.name);
  noContent(res);
});

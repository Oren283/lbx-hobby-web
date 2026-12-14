import { Router } from "express";
import { requireStaff, requirePage, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { ok, created } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";
import * as v from "./promo.validation.js";
import * as service from "./promo.service.js";

/* ───── Storefront: mount tại /promos (API.md §6.5) ───── */
export const publicRouter = Router();

/**
 * @openapi
 * /promos:
 *   get:
 *     tags: [Khuyến mãi]
 *     summary: Mã giảm giá khách chọn được (đang hoạt động, còn hạn, còn lượt, được phép hiện)
 *     responses:
 *       200: { description: OK }
 */
publicRouter.get("/", async (req, res) => ok(res, await service.listPublic()));

/* ───── Admin: mount tại /admin/promos (API.md §7.13). Sales chỉ xem. ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("promos"));
const write = requireRole("owner", "manager");
const T = "Khuyến mãi"; // chuỗi audit giống admin/app/(panel)/khuyen-mai/page.tsx

/**
 * @openapi
 * /admin/promos:
 *   get:
 *     tags: [Admin · Khuyến mãi]
 *     security: [{ bearerAuth: [] }]
 *     summary: Danh sách mã, kèm effectiveStatus (EXPIRED khi đã quá hạn)
 *     parameters:
 *       - { in: query, name: status, schema: { type: string } }
 *       - { in: query, name: q, schema: { type: string } }
 *     responses:
 *       200: { description: OK }
 *   post:
 *     tags: [Admin · Khuyến mãi]
 *     security: [{ bearerAuth: [] }]
 *     summary: Tạo mã (owner, manager)
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               code: { type: string, example: TET2027 }
 *               type: { type: string, enum: [PERCENT, AMOUNT, FREESHIP] }
 *               value: { type: integer, example: 10 }
 *               minOrder: { type: integer }
 *               limit: { type: integer }
 *               expiresAt: { type: string, format: date, example: "2027-02-28" }
 *               status: { type: string, enum: [ACTIVE, PAUSED, EXPIRED] }
 *     responses:
 *       201: { description: Created }
 *       409: { description: CONFLICT }
 * /admin/promos/{code}:
 *   patch:
 *     tags: [Admin · Khuyến mãi]
 *     security: [{ bearerAuth: [] }]
 *     summary: Sửa mã (không đổi được code)
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 *   delete:
 *     tags: [Admin · Khuyến mãi]
 *     security: [{ bearerAuth: [] }]
 *     summary: Xóa (đã có lượt dùng → tạm dừng)
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: "{ data: { result: deleted | paused } }" }
 */
adminRouter.get("/", validate({ query: v.listQuery }), async (req, res) => ok(res, await service.list(req.query)));
adminRouter.post("/", write, validate({ body: v.createBody }), async (req, res) => {
  const p = await service.create(req.body);
  await audit(req, "Thêm khuyến mãi", T, p.code);
  created(res, service.toAdmin(p));
});
adminRouter.patch("/:code", write, validate({ params: v.codeParams, body: v.updateBody }), async (req, res) => {
  const p = await service.update(req.params.code, req.body);
  await audit(req, "Cập nhật khuyến mãi", T, p.code);
  ok(res, service.toAdmin(p));
});
adminRouter.delete("/:code", write, validate({ params: v.codeParams }), async (req, res) => {
  const { promo, result } = await service.remove(req.params.code);
  await audit(req, result === "paused" ? "Tạm dừng khuyến mãi" : "Xóa khuyến mãi", T, `${promo.code}${result === "paused" ? " (đã có lượt dùng)" : ""}`);
  ok(res, { result });
});

import { Router } from "express";
import { optionalCustomer, requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { writeLimiter } from "../../middlewares/rateLimit.js";
import { codeParams as orderCodeParams, viewQuery } from "../orders/order.validation.js";
import * as v from "./return.validation.js";
import * as ctrl from "./return.controller.js";

/* ───── Storefront: mount tại /orders/:code/returns (API.md §6.7b) ───── */
export const publicRouter = Router({ mergeParams: true });

/**
 * @openapi
 * /orders/{code}/returns:
 *   get:
 *     tags: [Đổi trả]
 *     summary: Điều kiện đổi trả của đơn + các yêu cầu đã gửi (cần ?key hoặc token chủ đơn)
 *     security: [{}, { bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: code, required: true, schema: { type: string } }
 *       - { in: query, name: key, schema: { type: string } }
 *     responses:
 *       200: { description: "{ data: { eligible, reason, deadline, returnable, items } }" }
 *       404: { description: NOT_FOUND }
 *   post:
 *     tags: [Đổi trả]
 *     summary: Gửi yêu cầu đổi trả (đơn đã giao, trong hạn RETURN_WINDOW_DAYS ngày)
 *     security: [{}, { bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: code, required: true, schema: { type: string } }
 *       - { in: query, name: key, schema: { type: string } }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               items: { type: array, items: { type: object, properties: { sku: { type: string }, qty: { type: integer } } } }
 *               reason: { type: string, enum: [DEFECT, WRONG_ITEM, MISSING_PARTS, DAMAGED_SHIPPING, CHANGED_MIND] }
 *               resolution: { type: string, enum: [REFUND, EXCHANGE] }
 *               note: { type: string }
 *     responses:
 *       201: { description: "{ data: ReturnRequest }" }
 *       409: { description: CONFLICT (đang có yêu cầu chưa xong) }
 *       422: { description: RETURN_NOT_ALLOWED }
 */
publicRouter.get("/", optionalCustomer, validate({ params: orderCodeParams, query: viewQuery }), ctrl.listForOrder);
publicRouter.post("/", writeLimiter, optionalCustomer, validate({ params: orderCodeParams, query: viewQuery, body: v.createBody }), ctrl.create);

/* ───── Admin: mount tại /admin/returns (API.md §7.4) ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("orders"));

/**
 * @openapi
 * /admin/returns:
 *   get:
 *     tags: [Admin · Đơn hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Yêu cầu đổi trả + meta.counts theo trạng thái
 *     parameters:
 *       - { in: query, name: status, schema: { type: string } }
 *       - { in: query, name: orderCode, schema: { type: string } }
 *       - { in: query, name: q, schema: { type: string } }
 *     responses:
 *       200: { description: OK }
 * /admin/returns/{code}/status:
 *   post:
 *     tags: [Admin · Đơn hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Duyệt / từ chối / nhận hàng trả / hoàn tất (duyệt, từ chối, hoàn tất cần owner, manager, sales)
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               status: { type: string, enum: [APPROVED, REJECTED, RECEIVED, COMPLETED] }
 *               note: { type: string }
 *               restock: { type: boolean }
 *               refundAmount: { type: integer }
 *     responses:
 *       200: { description: OK }
 *       409: { description: INVALID_TRANSITION }
 */
adminRouter.get("/", validate({ query: v.adminListQuery }), ctrl.listAdmin);
adminRouter.post("/:code/status", validate({ params: v.codeParams, body: v.statusBody }), ctrl.setStatus);

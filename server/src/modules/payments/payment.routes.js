import { Router } from "express";
import { requireStaff, requirePage, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import * as v from "./payment.validation.js";
import * as ctrl from "./payment.controller.js";

/* ───── /admin/payments (API.md §7.18) ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("payments"));
const moneyRoles = requireRole("owner", "manager", "sales");
const managers = requireRole("owner", "manager");

/**
 * @openapi
 * /admin/payments:
 *   get:
 *     tags: [Admin · Thanh toán]
 *     security: [{ bearerAuth: [] }]
 *     summary: Danh sách giao dịch (meta.counts theo trạng thái thực tế, meta.sums)
 *     parameters:
 *       - { in: query, name: q, schema: { type: string }, description: "mã GD, mã đơn, mã giao dịch ngân hàng" }
 *       - { in: query, name: status, schema: { type: string }, description: "PENDING,SUCCESS,FAILED,EXPIRED" }
 *       - { in: query, name: kind, schema: { type: string }, description: "FULL,DEPOSIT,REMAINDER,REFUND" }
 *       - { in: query, name: method, schema: { type: string }, description: "VIETQR,VNPAY,COD,CASH,BANK" }
 *       - { in: query, name: reconciled, schema: { type: boolean } }
 *       - { in: query, name: from, schema: { type: string, format: date } }
 *       - { in: query, name: to, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: OK }
 * /admin/payments/orders/{code}:
 *   get:
 *     tags: [Admin · Thanh toán]
 *     security: [{ bearerAuth: [] }]
 *     summary: Tiền của một đơn (cọc, đã thu, đã hoàn, còn lại) + các giao dịch
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string, example: WEB13531 } }]
 *     responses:
 *       200: { description: OK }
 * /admin/payments/orders/{code}/collect:
 *   post:
 *     tags: [Admin · Thanh toán]
 *     security: [{ bearerAuth: [] }]
 *     summary: Ghi nhận tiền thu (cọc, phần còn lại hoặc cả đơn). owner/manager/sales
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               method: { type: string, enum: [VIETQR, VNPAY, COD, CASH, BANK] }
 *               amount: { type: integer, example: 500000 }
 *               bankRef: { type: string }
 *               note: { type: string }
 *     responses:
 *       201: { description: "{ data: { transaction, order } }" }
 *       409: { description: INVALID_TRANSITION }
 * /admin/payments/refunds:
 *   post:
 *     tags: [Admin · Thanh toán]
 *     security: [{ bearerAuth: [] }]
 *     summary: Hoàn tiền cho đơn đã hủy. owner/manager/sales
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               orderCode: { type: string }
 *               amount: { type: integer }
 *               method: { type: string, enum: [VIETQR, VNPAY, COD, CASH, BANK] }
 *               bankRef: { type: string }
 *               reason: { type: string }
 *     responses:
 *       201: { description: "{ data: { transaction, order } }" }
 * /admin/payments/{id}/reconcile:
 *   post:
 *     tags: [Admin · Thanh toán]
 *     security: [{ bearerAuth: [] }]
 *     summary: Đánh dấu đã / chưa đối soát. owner/manager
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { reconciled: { type: boolean }, note: { type: string } } }
 *     responses:
 *       200: { description: OK }
 * /admin/payments/reconciliation:
 *   get:
 *     tags: [Admin · Thanh toán]
 *     security: [{ bearerAuth: [] }]
 *     summary: Báo cáo đối soát (tổng theo phương thức, điểm lệch). owner/manager
 *     parameters:
 *       - { in: query, name: from, schema: { type: string, format: date } }
 *       - { in: query, name: to, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: OK }
 * /admin/payments/webhooks:
 *   get:
 *     tags: [Admin · Thanh toán]
 *     security: [{ bearerAuth: [] }]
 *     summary: Lịch sử IPN / webhook
 *     parameters:
 *       - { in: query, name: provider, schema: { type: string }, description: "vietqr,vnpay" }
 *       - { in: query, name: result, schema: { type: string } }
 *       - { in: query, name: q, schema: { type: string } }
 *     responses:
 *       200: { description: OK }
 */
adminRouter.get("/", validate({ query: v.listQuery }), ctrl.list);
adminRouter.get("/reconciliation", managers, validate({ query: v.reconciliationQuery }), ctrl.reconciliation);
adminRouter.get("/webhooks", validate({ query: v.webhooksQuery }), ctrl.webhooks);
adminRouter.post("/refunds", moneyRoles, validate({ body: v.refundBody }), ctrl.refund);
adminRouter.get("/orders/:code", validate({ params: v.codeParams }), ctrl.orderSummary);
adminRouter.post("/orders/:code/collect", moneyRoles, validate({ params: v.codeParams, body: v.collectBody }), ctrl.collect);
adminRouter.post("/:id/reconcile", managers, validate({ params: v.idParams, body: v.reconcileBody }), ctrl.reconcile);

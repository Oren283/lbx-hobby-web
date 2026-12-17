import { Router } from "express";
import { requireStaff, requirePage, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import * as v from "./preorder.validation.js";
import * as ctrl from "./preorder.controller.js";

/* ───── /admin/preorders (API.md §7.19) ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("preorders"));
const managers = requireRole("owner", "manager");
const moneyRoles = requireRole("owner", "manager", "sales");
const stockRoles = requireRole("owner", "manager", "warehouse");

/**
 * @openapi
 * /admin/preorders:
 *   get:
 *     tags: [Admin · Đặt trước]
 *     security: [{ bearerAuth: [] }]
 *     summary: Danh sách đợt đặt trước (suất đã giữ, tiền cọc đã thu, tiền còn phải thu)
 *     parameters:
 *       - { in: query, name: status, schema: { type: string }, description: "OPEN,CLOSED,RELEASED,ARRIVED,COMPLETED,CANCELLED" }
 *       - { in: query, name: q, schema: { type: string } }
 *     responses:
 *       200: { description: OK }
 *   post:
 *     tags: [Admin · Đặt trước]
 *     security: [{ bearerAuth: [] }]
 *     summary: Mở đợt đặt trước cho sản phẩm. owner/manager
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               sku: { type: string, example: MGX0001 }
 *               slots: { type: integer, example: 20 }
 *               deposit: { type: integer, example: 7350000 }
 *               expectedAt: { type: string, format: date, example: "2027-03-15" }
 *               cancelPolicy: { type: object, properties: { refundPercent: { type: integer, example: 50 }, note: { type: string } } }
 *               note: { type: string }
 *     responses:
 *       201: { description: Created }
 *       409: { description: CONFLICT (sản phẩm đã có đợt chưa kết thúc) }
 * /admin/preorders/{id}:
 *   get:
 *     tags: [Admin · Đặt trước]
 *     security: [{ bearerAuth: [] }]
 *     summary: Chi tiết đợt + danh sách khách đã cọc
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 *   patch:
 *     tags: [Admin · Đặt trước]
 *     security: [{ bearerAuth: [] }]
 *     summary: Sửa số suất, tiền cọc, ngày dự kiến, chính sách hủy cọc. owner/manager
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 * /admin/preorders/{id}/status:
 *   post:
 *     tags: [Admin · Đặt trước]
 *     security: [{ bearerAuth: [] }]
 *     summary: Đóng / mở lại nhận cọc (owner/manager), NCC đã phát hành (owner/manager/warehouse)
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { status: { type: string, enum: [OPEN, CLOSED, RELEASED] } } }
 *     responses:
 *       200: { description: OK }
 *       409: { description: INVALID_TRANSITION }
 * /admin/preorders/{id}/receive:
 *   post:
 *     tags: [Admin · Đặt trước]
 *     security: [{ bearerAuth: [] }]
 *     summary: Nhập hàng về kho (phiếu PN ở chi nhánh), đợt → ARRIVED. owner/manager/warehouse
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               supplierId: { type: string }
 *               storeId: { type: string }
 *               qty: { type: integer }
 *               unitCost: { type: integer }
 *               note: { type: string }
 *     responses:
 *       201: { description: "{ data: { campaign, slip } }" }
 * /admin/preorders/{id}/notify:
 *   post:
 *     tags: [Admin · Đặt trước]
 *     security: [{ bearerAuth: [] }]
 *     summary: Báo khách đã cọc thanh toán phần còn lại. owner/manager/sales
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: "{ data: { campaign, notified } }" }
 * /admin/preorders/{id}/orders/{code}/confirm-deposit:
 *   post:
 *     tags: [Admin · Đặt trước]
 *     security: [{ bearerAuth: [] }]
 *     summary: Xác nhận đã nhận tiền cọc của đơn. owner/manager/sales
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *       - { in: path, name: code, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: "{ data: { transaction, order } }" }
 * /admin/preorders/{id}/orders/{code}/cancel:
 *   post:
 *     tags: [Admin · Đặt trước]
 *     security: [{ bearerAuth: [] }]
 *     summary: Hủy cọc (hủy đơn, hoàn tiền theo chính sách). owner/manager/sales
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *       - { in: path, name: code, required: true, schema: { type: string } }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { reason: { type: string } } }
 *     responses:
 *       200: { description: "{ data: { order, refunded, campaign } }" }
 * /admin/preorders/{id}/complete:
 *   post:
 *     tags: [Admin · Đặt trước]
 *     security: [{ bearerAuth: [] }]
 *     summary: Hoàn tất đợt (hàng đã về, mọi đơn đã giao hoặc hủy). owner/manager
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 * /admin/preorders/{id}/cancel:
 *   post:
 *     tags: [Admin · Đặt trước]
 *     security: [{ bearerAuth: [] }]
 *     summary: Hủy đợt (khi không còn đơn chưa hủy). owner/manager
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 *       409: { description: IN_USE }
 */
adminRouter.get("/", validate({ query: v.listQuery }), ctrl.list);
adminRouter.post("/", managers, validate({ body: v.createBody }), ctrl.create);
adminRouter.get("/:id", validate({ params: v.idParams }), ctrl.get);
adminRouter.patch("/:id", managers, validate({ params: v.idParams, body: v.updateBody }), ctrl.update);
// Vai trò chi tiết theo trạng thái được kiểm tra trong service (đóng/mở: owner/manager; phát hành: + warehouse)
adminRouter.post("/:id/status", requireRole("owner", "manager", "warehouse"), validate({ params: v.idParams, body: v.statusBody }), ctrl.setStatus);
adminRouter.post("/:id/receive", stockRoles, validate({ params: v.idParams, body: v.receiveBody }), ctrl.receive);
adminRouter.post("/:id/notify", moneyRoles, validate({ params: v.idParams }), ctrl.notify);
adminRouter.post("/:id/orders/:code/confirm-deposit", moneyRoles, validate({ params: v.orderParams }), ctrl.confirmDeposit);
adminRouter.post("/:id/orders/:code/cancel", moneyRoles, validate({ params: v.orderParams, body: v.cancelOrderBody }), ctrl.cancelOrder);
adminRouter.post("/:id/complete", managers, validate({ params: v.idParams }), ctrl.complete);
adminRouter.post("/:id/cancel", managers, validate({ params: v.idParams }), ctrl.cancel);

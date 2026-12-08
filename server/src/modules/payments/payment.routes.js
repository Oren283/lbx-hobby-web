// Payment Routes: /webhooks/sepay (server-to-server) và /admin/payments (tra cứu, đối soát).
import { Router } from "express";
import { z } from "zod";
import { requireStaff, requirePage, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { writeLimiter } from "../../middlewares/rateLimit.js";
import { paginationSchema } from "../../utils/query.js";
import * as ctrl from "./payment.controller.js";

export const webhookRouter = Router();

/**
 * @openapi
 * /webhooks/sepay:
 *   post:
 *     tags: [Webhook]
 *     summary: SePay báo có chuyển khoản vào tài khoản của shop (webhook "Dùng để xác thực thanh toán")
 *     description: |
 *       Ký HMAC-SHA256 trên "{X-SePay-Timestamp}.{raw body}", header X-SePay-Signature = "sha256=<hex>", lệch giờ tối đa 5 phút.
 *       Tìm đơn theo `code` SePay trích từ nội dung (cấu trúc mã thanh toán WEB + số); chỉ chuyển đúng tổng đơn mới thanh toán, đơn tự chuyển Đã thanh toán.
 *       Idempotent theo `id`: gửi lại trả y nguyên kết quả lần đầu.
 *     parameters:
 *       - { in: header, name: X-SePay-Signature, required: true, schema: { type: string } }
 *       - { in: header, name: X-SePay-Timestamp, required: true, schema: { type: string } }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               id: { type: integer, example: 92704 }
 *               gateway: { type: string, example: Vietcombank }
 *               transactionDate: { type: string, example: "2026-12-03 11:08:33" }
 *               accountNumber: { type: string }
 *               subAccount: { type: string }
 *               code: { type: string, nullable: true, example: WEB13532 }
 *               content: { type: string }
 *               transferType: { type: string, enum: [in, out] }
 *               transferAmount: { type: integer }
 *               referenceCode: { type: string }
 *     responses:
 *       200: { description: "{ success: true } nếu giao dịch này thanh toán đơn; { success: false } nếu không khớp (cần xem / hoàn tiền)" }
 *       401: { description: Chữ ký sai, thiếu, quá hạn, hoặc server chưa cấu hình SEPAY_WEBHOOK_SECRET }
 */
webhookRouter.post("/sepay", ctrl.sepayWebhook);

/* ───── Admin: /admin/payments (API.md §7.4b). Cùng nhóm vai trò với thao tác tiền của đơn hàng ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("payments"), requireRole("owner", "manager", "sales"));

const isoDate = z.iso.date().or(z.iso.datetime());
const listQuery = z.object({
  ...paginationSchema,
  q: z.string().trim().max(100).optional(),
  result: z.string().optional(),
  source: z.string().optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});
const idParams = z.object({ transactionId: z.string().trim().min(1).max(100) });
const reconcileBody = z.object({ code: z.string().trim().toUpperCase().regex(/^WEB\d+$/).optional() });

/**
 * @openapi
 * /admin/payments:
 *   get:
 *     tags: [Admin · Thanh toán]
 *     security: [{ bearerAuth: [] }]
 *     summary: Tra cứu giao dịch chuyển khoản (mới nhất trước)
 *     parameters:
 *       - { in: query, name: q, schema: { type: string }, description: "mã đơn / mã giao dịch / mã tham chiếu" }
 *       - { in: query, name: result, schema: { type: string }, description: "MATCHED,IGNORED,RECEIVED" }
 *       - { in: query, name: source, schema: { type: string }, description: "webhook,reconciliation" }
 *       - { in: query, name: from, schema: { type: string, format: date } }
 *       - { in: query, name: to, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: "Paged<PaymentEvent> + meta.counts + meta.reconciliation" }
 */
adminRouter.get("/", validate({ query: listQuery }), ctrl.list);

/**
 * @openapi
 * /admin/payments/reconcile:
 *   post:
 *     tags: [Admin · Thanh toán]
 *     security: [{ bearerAuth: [] }]
 *     summary: Đối soát với SePay API (một đơn nếu có code, không thì mọi giao dịch mới)
 *     responses:
 *       200: { description: "{ fetched, matched, ignored, known }" }
 *       503: { description: Chưa cấu hình SEPAY_API_TOKEN }
 */
adminRouter.post("/reconcile", writeLimiter, validate({ body: reconcileBody }), ctrl.runReconcile);

/**
 * @openapi
 * /admin/payments/{transactionId}:
 *   get:
 *     tags: [Admin · Thanh toán]
 *     security: [{ bearerAuth: [] }]
 *     summary: Chi tiết một giao dịch (payload gốc chỉ cho chủ shop / quản lý)
 *     parameters: [{ in: path, name: transactionId, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: PaymentEvent + order }
 *       404: { description: NOT_FOUND }
 */
adminRouter.get("/:transactionId", validate({ params: idParams }), ctrl.get);

import { Router } from "express";
import { optionalCustomer, requireCustomer, requireStaff, requirePage, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { writeLimiter, lookupLimiter } from "../../middlewares/rateLimit.js";
import * as v from "./order.validation.js";
import * as ctrl from "./order.controller.js";
import { invoiceHtml } from "./invoice.js";

/* ───── /checkout (API.md §6.5) ───── */
export const checkoutRouter = Router();

/**
 * @openapi
 * /checkout/quote:
 *   post:
 *     tags: [Checkout]
 *     summary: Tính lại tổng tiền (phí ship, mã giảm giá, kiểm tra tồn)
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               items: { type: array, items: { type: object, properties: { sku: { type: string, example: BDI2190 }, qty: { type: integer, example: 1 } } } }
 *               method: { type: string, enum: [SHIP, PICKUP] }
 *               province: { type: string, example: TP Hồ Chí Minh }
 *               promoCode: { type: string, example: FREESHIP }
 *     responses:
 *       200: { description: "{ data: { items, subtotal, promo, discount, shipFee, fee, total } }" }
 *       422: { description: "OUT_OF_STOCK | PROMO_NOT_FOUND | PROMO_EXPIRED | PROMO_EXHAUSTED | PROMO_MIN_ORDER" }
 */
checkoutRouter.post("/quote", writeLimiter, validate({ body: v.quoteBody }), ctrl.quote);

/* ───── /orders (API.md §6.5) ───── */
export const publicRouter = Router();

/**
 * @openapi
 * /orders:
 *   post:
 *     tags: [Checkout]
 *     summary: Đặt hàng (khách vãng lai hoặc đã đăng nhập)
 *     security: [{}, { bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               items: { type: array, items: { type: object, properties: { sku: { type: string }, qty: { type: integer }, price: { type: integer } } } }
 *               customer: { type: object, properties: { name: { type: string }, phone: { type: string }, email: { type: string } } }
 *               method: { type: string, enum: [SHIP, PICKUP] }
 *               province: { type: string }
 *               address: { type: string }
 *               storeId: { type: string, nullable: true }
 *               payment: { type: string, enum: [VIETQR, VNPAY, COD] }
 *               promoCode: { type: string }
 *               note: { type: string }
 *     responses:
 *       201: { description: "{ data: Order & { accessKey, paymentInfo? } }" }
 *       422: { description: "PRICE_CHANGED | OUT_OF_STOCK | PROMO_*" }
 * /orders/{code}:
 *   get:
 *     tags: [Checkout]
 *     summary: Xem đơn (cần ?key=accessKey hoặc token của chủ đơn)
 *     security: [{}, { bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: code, required: true, schema: { type: string } }
 *       - { in: query, name: key, schema: { type: string } }
 *     responses:
 *       200: { description: "{ data: Order }" }
 *       404: { description: NOT_FOUND }
 */
/**
 * @openapi
 * /orders/vnpay-return:
 *   get:
 *     tags: [Checkout]
 *     summary: Storefront chuyển nguyên query VNPay trả về (vnp_*) để server kiểm tra chữ ký và ghi nhận thanh toán
 *     responses:
 *       200: { description: "{ data: { code, paid, message } }" }
 *       400: { description: "BAD_REQUEST (sai chữ ký)" }
 * /orders/lookup:
 *   post:
 *     tags: [Checkout]
 *     summary: Khách vãng lai tra cứu đơn bằng mã đơn + SĐT hoặc email đặt hàng (10 lần / 15 phút / IP)
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               code: { type: string, example: WEB13532 }
 *               contact: { type: string, example: "0901234567" }
 *     responses:
 *       200: { description: "{ data: Order & { accessKey (khóa tra cứu 24h), paymentInfo? } }" }
 *       404: { description: NOT_FOUND }
 *       429: { description: RATE_LIMITED }
 * /orders/{code}/vnpay:
 *   post:
 *     tags: [Checkout]
 *     summary: URL VNPay mới cho đơn VNPay chưa thanh toán, hoặc phần còn lại của đơn đã cọc (cần ?key hoặc token chủ đơn)
 *     security: [{}, { bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: code, required: true, schema: { type: string } }
 *       - { in: query, name: key, schema: { type: string } }
 *     responses:
 *       200: { description: "{ data: { payUrl } }" }
 *       404: { description: NOT_FOUND }
 *       409: { description: INVALID_TRANSITION }
 *       503: { description: PAYMENT_UNAVAILABLE }
 */
publicRouter.get("/vnpay-return", ctrl.vnpayReturn); // trước /:code
publicRouter.post("/lookup", lookupLimiter, validate({ body: v.lookupBody }), ctrl.lookup);
publicRouter.post("/", writeLimiter, optionalCustomer, validate({ body: v.createBody }), ctrl.create);
publicRouter.post("/:code/vnpay", writeLimiter, optionalCustomer, validate({ params: v.codeParams, query: v.viewQuery }), ctrl.vnpayPayUrl);
publicRouter.get("/:code", optionalCustomer, validate({ params: v.codeParams, query: v.viewQuery }), ctrl.view);

/* ───── /me/orders (API.md §6.6) ───── */
export const meRouter = Router();
meRouter.use(requireCustomer);

/**
 * @openapi
 * /me/orders:
 *   get:
 *     tags: [Tài khoản (khách hàng)]
 *     security: [{ bearerAuth: [] }]
 *     summary: Đơn hàng của tôi
 *     parameters: [{ in: query, name: status, schema: { type: string }, description: "PENDING,PROCESSING…" }]
 *     responses:
 *       200: { description: "Paged<Order>" }
 * /me/orders/{code}:
 *   get:
 *     tags: [Tài khoản (khách hàng)]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: "{ data: Order }" }
 * /me/orders/{code}/cancel:
 *   post:
 *     tags: [Tài khoản (khách hàng)]
 *     security: [{ bearerAuth: [] }]
 *     summary: Hủy đơn (chỉ khi còn chờ xác nhận)
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { reason: { type: string, example: Đổi ý } } }
 *     responses:
 *       200: { description: "{ data: Order }" }
 *       422: { description: ORDER_NOT_CANCELLABLE }
 */
meRouter.get("/", validate({ query: v.myListQuery }), ctrl.listMine);
meRouter.get("/:code", validate({ params: v.codeParams }), ctrl.getMine);
meRouter.post("/:code/cancel", validate({ params: v.codeParams, body: v.customerCancelBody }), ctrl.cancelMine);

/* ───── /admin/orders (API.md §7.4) ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("orders"));
const moneyRoles = requireRole("owner", "manager", "sales");

/**
 * @openapi
 * /admin/orders:
 *   get:
 *     tags: [Admin · Đơn hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Danh sách đơn + meta.counts cho tab
 *     parameters:
 *       - { in: query, name: q, schema: { type: string }, description: "mã đơn, tên, SĐT, email" }
 *       - { in: query, name: ship, schema: { type: string } }
 *       - { in: query, name: paid, schema: { type: string } }
 *       - { in: query, name: payment, schema: { type: string } }
 *       - { in: query, name: method, schema: { type: string } }
 *       - { in: query, name: from, schema: { type: string, format: date } }
 *       - { in: query, name: to, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: OK }
 * /admin/orders/export:
 *   get:
 *     tags: [Admin · Đơn hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Xuất CSV (cùng bộ lọc)
 *     responses:
 *       200: { description: text/csv }
 * /admin/orders/{code}:
 *   get:
 *     tags: [Admin · Đơn hàng]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 * /admin/orders/{code}/status:
 *   post:
 *     tags: [Admin · Đơn hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Chuyển trạng thái vận chuyển 1 bước
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               ship: { type: string, enum: [PROCESSING, SHIPPING, DELIVERED] }
 *               carrier: { type: string, enum: [GHN, GHTK, Viettel Post, J&T] }
 *               track: { type: string }
 *     responses:
 *       200: { description: OK }
 *       409: { description: INVALID_TRANSITION }
 *       422: { description: TRACKING_REQUIRED }
 * /admin/orders/{code}/payment:
 *   post:
 *     tags: [Admin · Đơn hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Xác nhận đã thu / hoàn tiền (owner, manager, sales)
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { paid: { type: string, enum: [PAID, REFUNDED] } } }
 *     responses:
 *       200: { description: OK }
 * /admin/orders/{code}/cancel:
 *   post:
 *     tags: [Admin · Đơn hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Hủy đơn (owner, manager, sales); hoàn kho nếu đã xuất
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 * /admin/orders/{code}/notes:
 *   post:
 *     tags: [Admin · Đơn hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Thêm ghi chú vào timeline
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 */
adminRouter.get("/", validate({ query: v.adminListQuery }), ctrl.listAdmin);
adminRouter.get("/export", validate({ query: v.exportQuery }), ctrl.exportCsv);
adminRouter.get("/:code", validate({ params: v.codeParams }), ctrl.getAdmin);

/**
 * @openapi
 * /admin/orders/{code}/invoice:
 *   get:
 *     tags: [Admin · Đơn hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Hóa đơn HTML để in
 *     parameters: [{ in: path, name: code, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: text/html }
 */
adminRouter.get("/:code/invoice", validate({ params: v.codeParams }), async (req, res) => {
  res.type("html").send(await invoiceHtml(req.params.code));
});
adminRouter.post("/:code/status", validate({ params: v.codeParams, body: v.statusBody }), ctrl.changeStatus);
adminRouter.post("/:code/payment", moneyRoles, validate({ params: v.codeParams, body: v.paymentBody }), ctrl.setPayment);
adminRouter.post("/:code/cancel", moneyRoles, validate({ params: v.codeParams, body: v.staffCancelBody }), ctrl.cancel);
adminRouter.post("/:code/notes", validate({ params: v.codeParams, body: v.noteBody }), ctrl.addNote);

/* ───── /webhooks (API.md §6.7) ───── */
export const webhookRouter = Router();

/**
 * @openapi
 * /webhooks/vietqr:
 *   post:
 *     tags: [Webhook]
 *     summary: Ngân hàng báo đã nhận chuyển khoản (ký HMAC-SHA256 ở header X-Signature)
 *     parameters: [{ in: header, name: X-Signature, required: true, schema: { type: string } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               transactionId: { type: string }
 *               amount: { type: integer }
 *               addInfo: { type: string, example: WEB13532 }
 *     responses:
 *       200: { description: "{ ok: true }" }
 *       401: { description: Chữ ký sai }
 */
webhookRouter.post("/vietqr", ctrl.vietqrWebhook);

/**
 * @openapi
 * /webhooks/vnpay/ipn:
 *   get:
 *     tags: [Webhook]
 *     summary: VNPay IPN báo kết quả giao dịch (query vnp_*, ký HMAC-SHA512)
 *     responses:
 *       200: { description: "{ RspCode, Message } theo đặc tả VNPay: 00 ok, 01 không có đơn, 02 đã xác nhận, 04 sai số tiền, 97 sai chữ ký, 99 lỗi" }
 */
webhookRouter.get("/vnpay/ipn", ctrl.vnpayIpn);

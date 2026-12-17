import { Router } from "express";
import { optionalCustomer, requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { writeLimiter } from "../../middlewares/rateLimit.js";
import * as v from "./review.validation.js";
import * as ctrl from "./review.controller.js";

/* ───── Storefront: mount tại /products/:slug/reviews (API.md §6.3) ───── */
export const publicRouter = Router({ mergeParams: true });

/**
 * @openapi
 * /products/{slug}/reviews:
 *   get:
 *     tags: [Đánh giá]
 *     summary: Đánh giá đang hiển thị, kèm meta.summary
 *     security: [{}, { bearerAuth: [] }]
 *     parameters: [{ in: path, name: slug, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: "Paged<Review> + meta.summary { avg, count, byStar }" }
 *   post:
 *     tags: [Đánh giá]
 *     summary: Gửi đánh giá (hiện ngay). Chỉ khách đã đăng nhập, đã mua và nhận sản phẩm, mỗi sản phẩm 1 lần
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: slug, required: true, schema: { type: string } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               star: { type: integer, example: 5 }
 *               text: { type: string, example: Khớp chắc, nhựa đẹp. }
 *               name: { type: string, example: Hoàng Long }
 *     responses:
 *       201: { description: "{ data: Review } (status APPROVED, verified true)" }
 *       401: { description: UNAUTHENTICATED }
 *       403: { description: REVIEW_NOT_ALLOWED }
 *       409: { description: CONFLICT (đã đánh giá) }
 */
/**
 * @openapi
 * /products/{slug}/reviews/eligibility:
 *   get:
 *     tags: [Đánh giá]
 *     summary: Khách hiện tại có được đánh giá không (đã mua + nhận hàng, chưa đánh giá)
 *     security: [{}, { bearerAuth: [] }]
 *     parameters: [{ in: path, name: slug, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: "{ data: { canReview, reason: LOGIN | NOT_PURCHASED | ALREADY_REVIEWED | null } }" }
 */
publicRouter.get("/", optionalCustomer, validate({ params: v.slugParams, query: v.publicListQuery }), ctrl.listForProduct);
publicRouter.get("/eligibility", optionalCustomer, validate({ params: v.slugParams }), ctrl.eligibility);
publicRouter.post("/", writeLimiter, optionalCustomer, validate({ params: v.slugParams, body: v.createBody }), ctrl.create);

/* ───── Admin: mount tại /admin/reviews (API.md §7.10) ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("reviews"));

/**
 * @openapi
 * /admin/reviews:
 *   get:
 *     tags: [Admin · Đánh giá]
 *     security: [{ bearerAuth: [] }]
 *     summary: Danh sách đánh giá kèm productName và meta.counts theo trạng thái
 *     parameters:
 *       - { in: query, name: status, schema: { type: string }, description: "APPROVED,HIDDEN" }
 *       - { in: query, name: star, schema: { type: integer } }
 *       - { in: query, name: sku, schema: { type: string } }
 *       - { in: query, name: q, schema: { type: string } }
 *     responses:
 *       200: { description: OK }
 * /admin/reviews/{id}:
 *   patch:
 *     tags: [Admin · Đánh giá]
 *     security: [{ bearerAuth: [] }]
 *     summary: Duyệt / ẩn / phản hồi
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { status: { type: string, enum: [APPROVED, HIDDEN] }, reply: { type: string } } }
 *     responses:
 *       200: { description: OK }
 *   delete:
 *     tags: [Admin · Đánh giá]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses:
 *       204: { description: No Content }
 */
adminRouter.get("/", validate({ query: v.adminListQuery }), ctrl.listAdmin);
adminRouter.patch("/:id", validate({ params: v.idParams, body: v.patchBody }), ctrl.patch);
adminRouter.delete("/:id", validate({ params: v.idParams }), ctrl.remove);

import { Router } from "express";
import { requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import * as v from "./post.validation.js";
import * as ctrl from "./post.controller.js";

/* ───── Storefront: mount tại /posts (API.md §6.4) ───── */
export const publicRouter = Router();

/**
 * @openapi
 * /posts:
 *   get:
 *     tags: [Tin tức]
 *     summary: Bài đã đăng (+ bài lên lịch đã tới giờ), mới nhất trước, không có body
 *     responses:
 *       200: { description: "Paged<Post>" }
 * /posts/{slug}:
 *   get:
 *     tags: [Tin tức]
 *     parameters: [{ in: path, name: slug, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: "{ data: Post }" }
 *       404: { description: NOT_FOUND }
 */
publicRouter.get("/", validate({ query: v.publicListQuery }), ctrl.listPublic);
publicRouter.get("/:slug", validate({ params: v.slugParams }), ctrl.getPublic);

/* ───── Admin: mount tại /admin/posts (API.md §7.11) ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("news"));

/**
 * @openapi
 * /admin/posts:
 *   get:
 *     tags: [Admin · Tin tức]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: status, schema: { type: string } }
 *       - { in: query, name: q, schema: { type: string } }
 *     responses:
 *       200: { description: OK }
 *   post:
 *     tags: [Admin · Tin tức]
 *     security: [{ bearerAuth: [] }]
 *     summary: Viết bài (author = nhân viên hiện tại)
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title: { type: string }
 *               slug: { type: string }
 *               excerpt: { type: string }
 *               body: { type: array, items: { type: string } }
 *               status: { type: string, enum: [PUBLISHED, DRAFT, SCHEDULED] }
 *               publishAt: { type: string, format: date-time }
 *     responses:
 *       201: { description: Created }
 * /admin/posts/{slug}:
 *   get:
 *     tags: [Admin · Tin tức]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: slug, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 *   patch:
 *     tags: [Admin · Tin tức]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: slug, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 *       409: { description: CONFLICT (slug đã có) }
 *   delete:
 *     tags: [Admin · Tin tức]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: slug, required: true, schema: { type: string } }]
 *     responses:
 *       204: { description: No Content }
 */
adminRouter.get("/", validate({ query: v.adminListQuery }), ctrl.listAdmin);
adminRouter.post("/", validate({ body: v.createBody }), ctrl.create);
adminRouter.get("/:slug", validate({ params: v.slugParams }), ctrl.getAdmin);
adminRouter.patch("/:slug", validate({ params: v.slugParams, body: v.updateBody }), ctrl.update);
adminRouter.delete("/:slug", validate({ params: v.slugParams }), ctrl.remove);

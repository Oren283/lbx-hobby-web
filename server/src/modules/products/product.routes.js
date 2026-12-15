import { Router } from "express";
import { requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import * as v from "./product.validation.js";
import * as ctrl from "./product.controller.js";

/* ───── Storefront: mount tại /products ───── */
export const publicRouter = Router();

/**
 * @openapi
 * /products:
 *   get:
 *     tags: [Sản phẩm]
 *     summary: Danh sách sản phẩm đang bán + facets cho sidebar
 *     parameters:
 *       - { in: query, name: category, schema: { type: string }, description: "slug, hoặc tat-ca / hang-moi-ve / hang-order" }
 *       - { in: query, name: q, schema: { type: string }, description: "Tìm theo tên, thương hiệu, SKU (không phân biệt dấu)" }
 *       - { in: query, name: brand, schema: { type: string }, description: "Danh sách, phân tách bằng dấu phẩy" }
 *       - { in: query, name: minPrice, schema: { type: integer } }
 *       - { in: query, name: maxPrice, schema: { type: integer } }
 *       - { in: query, name: inStock, schema: { type: boolean } }
 *       - { in: query, name: featured, schema: { type: boolean } }
 *       - { in: query, name: isNew, schema: { type: boolean } }
 *       - { in: query, name: preorder, schema: { type: boolean }, description: "Chỉ hàng đặt trước, kết hợp được với category" }
 *       - { in: query, name: skus, schema: { type: string } }
 *       - { in: query, name: sort, schema: { type: string, enum: [newest, price_asc, price_desc, bestselling, name] } }
 *       - { in: query, name: page, schema: { type: integer, default: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, default: 20 } }
 *     responses:
 *       200: { description: "{ data: ProductPublic[], meta: { page, limit, total, totalPages, facets } }" }
 * /products/{slug}:
 *   get:
 *     tags: [Sản phẩm]
 *     summary: Chi tiết sản phẩm
 *     parameters: [{ in: path, name: slug, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 *       404: { description: NOT_FOUND }
 * /products/{slug}/related:
 *   get:
 *     tags: [Sản phẩm]
 *     summary: Sản phẩm cùng danh mục cha
 *     parameters: [{ in: path, name: slug, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 * /products/{slug}/similar-price:
 *   get:
 *     tags: [Sản phẩm]
 *     summary: Sản phẩm có giá trong khoảng ±60%
 *     parameters: [{ in: path, name: slug, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 */
publicRouter.get("/", validate({ query: v.publicListQuery }), ctrl.listPublic);
publicRouter.get("/:slug", validate({ params: v.slugParams }), ctrl.getPublic);
publicRouter.get("/:slug/related", validate({ params: v.slugParams, query: v.limitQuery }), ctrl.related);
publicRouter.get("/:slug/similar-price", validate({ params: v.slugParams, query: v.limitQuery }), ctrl.similarPrice);

/**
 * @openapi
 * /products/{slug}/availability:
 *   get:
 *     tags: [Sản phẩm]
 *     summary: Số lượng có thể bán + chi nhánh còn hàng
 *     parameters: [{ in: path, name: slug, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: "{ data: { sku, available, stores: [{ storeId, name, available }] } }" }
 */
publicRouter.get("/:slug/availability", validate({ params: v.slugParams }), ctrl.availability);

/* ───── Admin: mount tại /admin/products ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("products"));

/**
 * @openapi
 * /admin/products:
 *   get:
 *     tags: [Admin · Sản phẩm]
 *     security: [{ bearerAuth: [] }]
 *     summary: Danh sách sản phẩm (đủ field admin)
 *     parameters:
 *       - { in: query, name: q, schema: { type: string } }
 *       - { in: query, name: category, schema: { type: string } }
 *       - { in: query, name: status, schema: { type: string } }
 *       - { in: query, name: stock, schema: { type: string }, description: "in,low,out" }
 *       - { in: query, name: sort, schema: { type: string }, description: "vd. -createdAt" }
 *     responses:
 *       200: { description: OK }
 *   post:
 *     tags: [Admin · Sản phẩm]
 *     security: [{ bearerAuth: [] }]
 *     summary: Thêm sản phẩm
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [sku, name, brand, category, price, cost, status]
 *             properties:
 *               sku: { type: string, example: MB0355 }
 *               name: { type: string }
 *               brand: { type: string, example: Bandai Spirits }
 *               category: { type: string, example: metal-build }
 *               price: { type: integer, example: 8091000 }
 *               oldPrice: { type: integer, nullable: true }
 *               cost: { type: integer }
 *               status: { type: string, enum: [ACTIVE, HIDDEN, DISCONTINUED] }
 *               stock: { type: integer }
 *               images: { type: array, items: { type: string } }
 *     responses:
 *       201: { description: Created }
 *       409: { description: CONFLICT }
 * /admin/products/bulk-status:
 *   post:
 *     tags: [Admin · Sản phẩm]
 *     security: [{ bearerAuth: [] }]
 *     summary: Đổi trạng thái hàng loạt
 *     responses:
 *       200: { description: "{ data: { updated } }" }
 * /admin/products/bulk-delete:
 *   post:
 *     tags: [Admin · Sản phẩm]
 *     security: [{ bearerAuth: [] }]
 *     summary: Xóa hàng loạt (sản phẩm đã có đơn → ngừng bán)
 *     responses:
 *       200: { description: "{ data: { deleted, discontinued } }" }
 * /admin/products/{sku}:
 *   get:
 *     tags: [Admin · Sản phẩm]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: sku, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 *   patch:
 *     tags: [Admin · Sản phẩm]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: sku, required: true, schema: { type: string } }]
 *     summary: Sửa sản phẩm (không đổi được sku và stock)
 *     responses:
 *       200: { description: OK }
 *   delete:
 *     tags: [Admin · Sản phẩm]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: sku, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: "{ data: { result: deleted | discontinued } }" }
 */
adminRouter.get("/", validate({ query: v.adminListQuery }), ctrl.listAdmin);
adminRouter.post("/", validate({ body: v.createBody }), ctrl.create);
adminRouter.post("/bulk-status", validate({ body: v.bulkStatusBody }), ctrl.bulkStatus);
adminRouter.post("/bulk-delete", validate({ body: v.bulkDeleteBody }), ctrl.bulkDelete);
adminRouter.get("/:sku", validate({ params: v.skuParams }), ctrl.getAdmin);
adminRouter.patch("/:sku", validate({ params: v.skuParams, body: v.updateBody }), ctrl.update);
adminRouter.delete("/:sku", validate({ params: v.skuParams }), ctrl.remove);

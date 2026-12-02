import { Router } from "express";
import { requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import * as v from "./inventory.validation.js";
import * as ctrl from "./inventory.controller.js";

/*
 * Admin: mount tại /admin (API.md §7.7). Middleware gắn theo từng route,
 * KHÔNG dùng router.use() vì router này dùng chung tiền tố /admin với module khác.
 */
export const adminRouter = Router();
const guard = [requireStaff, requirePage("inventory")];

/**
 * @openapi
 * /admin/inventory:
 *   get:
 *     tags: [Admin · Kho hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Tồn kho (đang giữ, có thể bán, giá trị) + meta.totalValue
 *     parameters:
 *       - { in: query, name: q, schema: { type: string } }
 *       - { in: query, name: sort, schema: { type: string }, description: "sku, -stock, name…" }
 *     responses:
 *       200: { description: OK }
 * /admin/stock-moves:
 *   get:
 *     tags: [Admin · Kho hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Thẻ kho
 *     parameters:
 *       - { in: query, name: sku, schema: { type: string } }
 *       - { in: query, name: q, schema: { type: string }, description: "mã phiếu hoặc SKU" }
 *       - { in: query, name: dir, schema: { type: string }, description: "IN,OUT,ADJ" }
 *       - { in: query, name: type, schema: { type: string }, description: "PURCHASE,SALE,RETURN,STOCKTAKE" }
 *       - { in: query, name: from, schema: { type: string, format: date } }
 *       - { in: query, name: to, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: OK }
 * /admin/stock/imports:
 *   post:
 *     tags: [Admin · Kho hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Phiếu nhập mua (PN…)
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               supplierId: { type: string }
 *               lines: { type: array, items: { type: object, properties: { sku: { type: string, example: BDI2318 }, qty: { type: integer, example: 20 }, unitCost: { type: integer, example: 140000 } } } }
 *               note: { type: string }
 *     responses:
 *       201: { description: "{ data: { slip, moves } }" }
 * /admin/stock/adjustments:
 *   post:
 *     tags: [Admin · Kho hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Kiểm kho (KK…). Không lệch → { slip null }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               sku: { type: string, example: GH0120 }
 *               actual: { type: integer, example: 21 }
 *               note: { type: string }
 *     responses:
 *       200: { description: "{ data: { slip: null } }" }
 *       201: { description: "{ data: { slip, move } }" }
 *       409: { description: VERSION_CONFLICT }
 */
adminRouter.get("/inventory", ...guard, validate({ query: v.inventoryQuery }), ctrl.listInventory);
adminRouter.get("/stock-moves", ...guard, validate({ query: v.movesQuery }), ctrl.listMoves);
adminRouter.post("/stock/imports", ...guard, validate({ body: v.importBody }), ctrl.importStock);
adminRouter.post("/stock/adjustments", ...guard, validate({ body: v.adjustmentBody }), ctrl.stocktake);

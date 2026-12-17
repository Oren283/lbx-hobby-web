import { Router } from "express";
import { requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import * as v from "./branch.validation.js";
import * as ctrl from "./branch.controller.js";

/*
 * Admin: mount tại /admin (API.md §7.20). Middleware gắn theo từng route vì tiền tố /admin dùng chung với module khác.
 */
export const adminRouter = Router();
const guard = [requireStaff, requirePage("inventory", "branchStock")];

/**
 * @openapi
 * /admin/branches:
 *   get:
 *     tags: [Admin · Tồn chi nhánh]
 *     security: [{ bearerAuth: [] }]
 *     summary: Danh sách chi nhánh (cũ nhất là chi nhánh mặc định) để chọn kho
 *     responses:
 *       200: { description: "[{ id, name, province, status, isDefault }]" }
 * /admin/stock/branches:
 *   get:
 *     tags: [Admin · Tồn chi nhánh]
 *     security: [{ bearerAuth: [] }]
 *     summary: Bảng tồn sản phẩm × chi nhánh + cột tổng (meta.branches, meta.totals)
 *     parameters:
 *       - { in: query, name: q, schema: { type: string } }
 *     responses:
 *       200: { description: OK }
 * /admin/stock/transfers:
 *   get:
 *     tags: [Admin · Tồn chi nhánh]
 *     security: [{ bearerAuth: [] }]
 *     summary: Lịch sử điều chuyển (phiếu CK…)
 *     parameters:
 *       - { in: query, name: q, schema: { type: string }, description: "mã phiếu hoặc SKU" }
 *       - { in: query, name: storeId, schema: { type: string }, description: "chi nhánh chuyển hoặc nhận" }
 *       - { in: query, name: from, schema: { type: string, format: date } }
 *       - { in: query, name: to, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: OK }
 *   post:
 *     tags: [Admin · Tồn chi nhánh]
 *     security: [{ bearerAuth: [] }]
 *     summary: Chuyển kho giữa hai chi nhánh (tổng không đổi)
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               fromStoreId: { type: string }
 *               toStoreId: { type: string }
 *               lines: { type: array, items: { type: object, properties: { sku: { type: string, example: BDI2190 }, qty: { type: integer, example: 2 } } } }
 *               note: { type: string }
 *     responses:
 *       201: { description: "{ data: { slip, transfer } }" }
 *       422: { description: INSUFFICIENT_STOCK }
 * /admin/stock/exports:
 *   post:
 *     tags: [Admin · Tồn chi nhánh]
 *     security: [{ bearerAuth: [] }]
 *     summary: Xuất khác ở một chi nhánh (phiếu XH…, hàng hỏng, quà tặng…)
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               storeId: { type: string }
 *               lines: { type: array, items: { type: object, properties: { sku: { type: string }, qty: { type: integer } } } }
 *               reason: { type: string, example: Hộp móp, trả nhà cung cấp }
 *     responses:
 *       201: { description: "{ data: { slip, moves } }" }
 *       422: { description: INSUFFICIENT_STOCK }
 */
adminRouter.get("/branches", requireStaff, requirePage("inventory", "branchStock", "preorders"), ctrl.listBranches);
adminRouter.get("/stock/branches", ...guard, validate({ query: v.matrixQuery }), ctrl.matrix);
adminRouter.get("/stock/transfers", ...guard, validate({ query: v.transfersQuery }), ctrl.listTransfers);
adminRouter.post("/stock/transfers", ...guard, validate({ body: v.transferBody }), ctrl.transfer);
adminRouter.post("/stock/exports", ...guard, validate({ body: v.exportBody }), ctrl.exportStock);

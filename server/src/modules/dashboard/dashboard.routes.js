import { Router } from "express";
import { z } from "zod";
import { requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { ok } from "../../utils/response.js";
import * as service from "./dashboard.service.js";

/*
 * Mount tại /admin (API.md §7.2, §7.3). Middleware gắn theo route vì dùng chung tiền tố /admin.
 */
export const adminRouter = Router();

/**
 * @openapi
 * /admin/dashboard:
 *   get:
 *     tags: [Admin · Tổng quan]
 *     security: [{ bearerAuth: [] }]
 *     summary: Doanh thu hôm nay + 14 ngày, đơn chờ / đang giao, hàng sắp hết, đơn mới, bán chạy
 *     parameters: [{ in: query, name: date, schema: { type: string, format: date }, description: "mặc định hôm nay (giờ VN)" }]
 *     responses:
 *       200: { description: OK }
 * /admin/notifications:
 *   get:
 *     tags: [Admin · Tổng quan]
 *     security: [{ bearerAuth: [] }]
 *     summary: Chuông thông báo, lọc theo quyền của vai trò
 *     responses:
 *       200: { description: "{ data: [{ kind, key, msg, href }] }" }
 */
adminRouter.get("/dashboard", requireStaff, requirePage("dashboard"), validate({ query: z.object({ date: z.iso.date().optional() }) }), async (req, res) =>
  ok(res, await service.dashboard(req.query.date)),
);
adminRouter.get("/notifications", requireStaff, requirePage("profile"), async (req, res) => ok(res, await service.notifications(req.staff.role)));

import { Router } from "express";
import { z } from "zod";
import { requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { ok, paged } from "../../utils/response.js";
import { paginationSchema } from "../../utils/query.js";
import * as service from "./customerAdmin.service.js";

const listQuery = z.object({
  ...paginationSchema,
  q: z.string().trim().max(100).optional(),
  tier: z.string().optional(), // VIP,Thân thiết,Mới
  sort: z.string().regex(/^-?(spent|orders|lastOrderAt|name|registeredAt)$/).optional(),
  registered: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
});
const keyParams = z.object({ key: z.string().trim().min(1).max(200) });

/* ───── Admin: mount tại /admin/customers (API.md §7.9) ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("customers"));

/**
 * @openapi
 * /admin/customers:
 *   get:
 *     tags: [Admin · Khách hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Khách hàng gom từ đơn (theo SĐT) + tài khoản đã đăng ký, kèm hạng; meta.counts theo hạng
 *     parameters:
 *       - { in: query, name: q, schema: { type: string } }
 *       - { in: query, name: tier, schema: { type: string }, description: "VIP,Thân thiết,Mới" }
 *       - { in: query, name: sort, schema: { type: string, default: "-spent" }, description: "spent | orders | lastOrderAt | name | registeredAt, tiền tố - = giảm dần" }
 *       - { in: query, name: registered, schema: { type: boolean }, description: "true = chỉ khách có tài khoản, false = chỉ khách vãng lai" }
 *     responses:
 *       200: { description: "Paged<Customer>" }
 * /admin/customers/{key}:
 *   get:
 *     tags: [Admin · Khách hàng]
 *     security: [{ bearerAuth: [] }]
 *     summary: Chi tiết khách (key = SĐT) + 20 đơn gần nhất
 *     parameters: [{ in: path, name: key, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 *       404: { description: NOT_FOUND }
 */
adminRouter.get("/", validate({ query: listQuery }), async (req, res) => {
  const { items, total, counts } = await service.list(req.query);
  paged(res, items, { ...req.query, total }, { counts });
});
adminRouter.get("/:key", validate({ params: keyParams }), async (req, res) => ok(res, await service.get(req.params.key)));

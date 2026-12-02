import { Router } from "express";
import { z } from "zod";
import { AuditLog } from "./auditLog.model.js";
import { requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { paged, ok } from "../../utils/response.js";
import { paginationSchema, csv, skipOf, escapeRegex } from "../../utils/query.js";
import { dateRange } from "../../utils/format.js";

const isoDate = z.iso.date().or(z.iso.datetime());
const listQuery = z.object({
  ...paginationSchema,
  limit: z.coerce.number().int().min(1).max(100).default(50),
  q: z.string().trim().max(100).optional(),
  action: z.string().optional(),
  target: z.string().optional(),
  by: z.string().optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});

/* ───── Admin: mount tại /admin/audit-logs (API.md §7.15), chỉ đọc ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("audit"));

/**
 * @openapi
 * /admin/audit-logs:
 *   get:
 *     tags: [Admin · Nhật ký]
 *     security: [{ bearerAuth: [] }]
 *     summary: Nhật ký thao tác (mới nhất trước)
 *     parameters:
 *       - { in: query, name: q, schema: { type: string }, description: "tìm trong chi tiết" }
 *       - { in: query, name: action, schema: { type: string } }
 *       - { in: query, name: target, schema: { type: string } }
 *       - { in: query, name: by, schema: { type: string }, description: "tên nhân viên" }
 *       - { in: query, name: from, schema: { type: string, format: date } }
 *       - { in: query, name: to, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: "Paged<AuditLog>" }
 */
adminRouter.get("/", validate({ query: listQuery }), async (req, res) => {
  const q = req.query;
  const filter = {};
  if (q.q) filter.detail = new RegExp(escapeRegex(q.q), "i");
  for (const k of ["action", "target", "by"]) {
    const v = csv(q[k]);
    if (v.length) filter[k] = { $in: v };
  }
  const range = dateRange(q.from, q.to);
  if (range) filter.t = range;

  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ t: -1, _id: -1 }).skip(skipOf(q)).limit(q.limit),
    AuditLog.countDocuments(filter),
  ]);
  paged(res, items.map((a) => a.toJSON()), { ...q, total });
});

/** GET /admin/me/activity: thao tác của chính mình (quyền profile). Mount trong staff.routes. */
export async function myActivity(req, res) {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const items = await AuditLog.find({ staffId: req.staff._id }).sort({ t: -1 }).limit(limit);
  ok(res, items.map((a) => a.toJSON()));
}

import { Router } from "express";
import { z } from "zod";
import { requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { ok, created, noContent, paged } from "../../utils/response.js";
import { ApiError } from "../../utils/ApiError.js";
import { paginationSchema } from "../../utils/query.js";
import { audit } from "../audit/audit.service.js";
import { getSettings, updateSettings } from "./settings.service.js";
import * as svc from "./chatbot.service.js";

const T = "Chatbot"; // chuỗi audit target
const objectId = z.string().regex(/^[a-f\d]{24}$/i, { error: "Mã không hợp lệ." });
const idParams = z.object({ id: objectId });
const convParams = z.object({ id: z.uuid() });

const settingsBody = z
  .object({
    enabled: z.boolean(),
    dailyPerIp: z.number().int().min(0).max(1_000_000),
    dailyTokens: z.number().int().min(0).max(1_000_000_000),
    minScore: z.number().min(0).max(1),
    topK: z.number().int().min(1).max(10),
    maxOutputTokens: z.number().int().min(256).max(8192),
  })
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, "Không có gì để cập nhật.");

const docBody = z.object({ title: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(20000), enabled: z.boolean().default(true) });
const docPatch = docBody.partial().extend({ enabled: z.boolean().optional() }).refine((b) => Object.keys(b).length > 0, "Không có gì để cập nhật.");

/* ───── Admin: mount tại /admin/chatbot (API.md §7.17) ───── */
export const adminRouter = Router();
adminRouter.use(requireStaff, requirePage("chatbot"));

/**
 * @openapi
 * /admin/chatbot/settings:
 *   get: { tags: [Admin · Chatbot], security: [{ bearerAuth: [] }], summary: Cấu hình LBX Bot, responses: { 200: { description: OK } } }
 *   put: { tags: [Admin · Chatbot], security: [{ bearerAuth: [] }], summary: Cập nhật cấu hình (một phần), responses: { 200: { description: OK } } }
 */
adminRouter.get("/settings", async (_req, res) => ok(res, await getSettings()));
adminRouter.put("/settings", validate({ body: settingsBody }), async (req, res) => {
  const s = await updateSettings(req.body);
  await audit(req, "Cập nhật cấu hình chatbot", T, Object.entries(req.body).map(([k, v]) => `${k}=${v}`).join(", "));
  ok(res, s);
});

/**
 * @openapi
 * /admin/chatbot/stats:
 *   get: { tags: [Admin · Chatbot], security: [{ bearerAuth: [] }], summary: "Lượt dùng theo ngày + quy mô kho kiến thức", parameters: [{ in: query, name: days, schema: { type: integer, default: 14 } }], responses: { 200: { description: OK } } }
 */
adminRouter.get("/stats", validate({ query: { days: z.coerce.number().int().min(1).max(90).default(14) } }), async (req, res) => ok(res, await svc.stats(req.query.days)));

/**
 * @openapi
 * /admin/chatbot/conversations:
 *   get: { tags: [Admin · Chatbot], security: [{ bearerAuth: [] }], summary: Danh sách hội thoại, responses: { 200: { description: "Paged" } } }
 * /admin/chatbot/conversations/{id}:
 *   get: { tags: [Admin · Chatbot], security: [{ bearerAuth: [] }], summary: Chi tiết hội thoại, responses: { 200: { description: OK } } }
 *   delete: { tags: [Admin · Chatbot], security: [{ bearerAuth: [] }], summary: Xóa hội thoại, responses: { 204: { description: OK } } }
 */
const convQuery = z.object({
  ...paginationSchema,
  q: z.string().trim().max(100).optional(),
  flagged: z.enum(["true", "false"]).optional().transform((v) => v === "true"),
});
adminRouter.get("/conversations", validate({ query: convQuery }), async (req, res) => {
  const { items, total } = await svc.listConversations(req.query);
  paged(res, items, { ...req.query, total });
});
adminRouter.get("/conversations/:id", validate({ params: convParams }), async (req, res) => ok(res, await svc.getConversation(req.params.id)));
adminRouter.delete("/conversations/:id", validate({ params: convParams }), async (req, res) => {
  await svc.deleteConversation(req.params.id);
  await audit(req, "Xóa hội thoại chatbot", T, req.params.id);
  noContent(res);
});

/**
 * @openapi
 * /admin/chatbot/knowledge:
 *   get: { tags: [Admin · Chatbot], security: [{ bearerAuth: [] }], summary: Các đoạn trong kho vector (không kèm vector), responses: { 200: { description: "Paged" } } }
 */
adminRouter.get(
  "/knowledge",
  validate({ query: z.object({ ...paginationSchema, source: z.enum(["file", "product", "post", "store", "custom"]).optional(), q: z.string().trim().max(100).optional() }) }),
  async (req, res) => {
    const { items, total } = await svc.listChunks(req.query);
    paged(res, items, { ...req.query, total });
  },
);

/**
 * @openapi
 * /admin/chatbot/documents:
 *   get: { tags: [Admin · Chatbot], security: [{ bearerAuth: [] }], summary: Tài liệu admin viết, responses: { 200: { description: OK } } }
 *   post: { tags: [Admin · Chatbot], security: [{ bearerAuth: [] }], summary: Thêm tài liệu, responses: { 201: { description: OK } } }
 * /admin/chatbot/documents/{id}:
 *   put: { tags: [Admin · Chatbot], security: [{ bearerAuth: [] }], summary: Sửa tài liệu, responses: { 200: { description: OK } } }
 *   delete: { tags: [Admin · Chatbot], security: [{ bearerAuth: [] }], summary: Xóa tài liệu, responses: { 204: { description: OK } } }
 */
adminRouter.get("/documents", async (_req, res) => ok(res, await svc.listDocuments()));
adminRouter.post("/documents", validate({ body: docBody }), async (req, res) => {
  const d = await svc.createDocument(req.body);
  await audit(req, "Thêm tài liệu chatbot", T, d.title);
  created(res, d);
});
adminRouter.put("/documents/:id", validate({ params: idParams, body: docPatch }), async (req, res) => {
  const d = await svc.updateDocument(req.params.id, req.body);
  await audit(req, "Cập nhật tài liệu chatbot", T, d.title);
  ok(res, d);
});
adminRouter.delete("/documents/:id", validate({ params: idParams }), async (req, res) => {
  const d = await svc.deleteDocument(req.params.id);
  await audit(req, "Xóa tài liệu chatbot", T, d.title);
  noContent(res);
});

/**
 * @openapi
 * /admin/chatbot/sync:
 *   post: { tags: [Admin · Chatbot], security: [{ bearerAuth: [] }], summary: Đồng bộ kho kiến thức ngay, responses: { 200: { description: "{ total, embedded, removed }" }, 503: { description: AI_UNAVAILABLE } } }
 */
adminRouter.post("/sync", async (req, res) => {
  let result;
  try {
    result = await svc.sync();
  } catch (err) {
    console.error("Chatbot: đồng bộ lỗi:", err.message);
    throw err.status ? err : new ApiError("AI_UNAVAILABLE");
  }
  await audit(req, "Đồng bộ kho kiến thức", T, `${result.embedded} đoạn mới, ${result.removed} đoạn bị xóa`);
  ok(res, result);
});

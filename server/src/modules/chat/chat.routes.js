import { Router } from "express";
import { z } from "zod";
import { requireCustomer, requireStaff, requirePage } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { chatLimiter } from "../../middlewares/rateLimit.js";
import { ok } from "../../utils/response.js";
import * as chat from "./chat.service.js";
import * as assistant from "./assistant.service.js";

const messages = z
  // skus: thẻ sản phẩm storefront đã hiện dưới tin assistant đó, để hiểu "sản phẩm này" ở câu sau (API.md §6.8)
  .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(8000), skus: z.array(z.string().trim().toUpperCase().max(40)).max(6).optional() }))
  .min(1)
  .max(12)
  .refine((m) => m.at(-1)?.role === "user", "Tin nhắn cuối phải là câu hỏi.");
const image = z.object({ mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]), data: z.base64().max(900_000, { error: "Ảnh quá lớn." }) });
const publicBody = z.object({
  messages,
  conversationId: z.uuid().optional(),
  image: image.optional(),
  orderKeys: z.array(z.object({ code: z.string().max(20), key: z.string().max(64) })).max(5).optional(),
});
// Không gửi token = khách vãng lai; token hết hạn → 401 để trình duyệt làm mới, không âm thầm coi là vãng lai
const customerIfSent = (req, res, next) => (req.get("authorization") ? requireCustomer(req, res, next) : next());

/**
 * @openapi
 * /chat:
 *   post:
 *     tags: [Chat AI]
 *     summary: LBX Bot tư vấn khách (Gemini)
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, properties: { messages: { type: array, items: { type: object } }, conversationId: { type: string, format: uuid }, image: { type: object, properties: { mimeType: { type: string }, data: { type: string, format: byte } } } } } } } }
 *     responses:
 *       200: { description: "{ data: { reply, intent, products, detail?, compare?, suggestions, conversationId } }" }
 *       503: { description: AI_UNAVAILABLE }
 */
export const publicRouter = Router();
publicRouter.post("/", chatLimiter, customerIfSent, validate({ body: publicBody }), async (req, res) => ok(res, await chat.reply(req.body.messages, req.body.conversationId, { ip: req.ip, image: req.body.image, customer: req.customer, orderKeys: req.body.orderKeys })));

/**
 * @openapi
 * /admin/assistant:
 *   post:
 *     tags: [Chat AI]
 *     security: [{ bearerAuth: [] }]
 *     summary: Trợ lý AI nội bộ, chỉ đọc; công cụ theo quyền vai trò, JWT + RBAC kiểm lại trước mỗi lần gọi công cụ
 *     requestBody: { required: true, content: { application/json: { schema: { type: object, properties: { messages: { type: array, items: { type: object } } } } } } }
 *     responses:
 *       200: { description: "{ data: { reply, blocks } }" }
 *       429: { description: RATE_LIMITED / CHAT_QUOTA }
 *       503: { description: AI_UNAVAILABLE (lỗi Gemini, trợ lý tắt hoặc công tắc khẩn cấp) }
 */
export const adminRouter = Router();
// Lịch sử admin: chỉ user/assistant, không nhận skus của LBX Bot; tối đa 12 tin
const adminBody = z.object({ messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(8000) }).strict()).min(1).max(12).refine((m) => m.at(-1)?.role === "user", "Tin nhắn cuối phải là câu hỏi.") }).strict();
const bearerOf = (req) => (req.get("authorization") ?? "").slice(7).trim();
adminRouter.post("/", chatLimiter, requireStaff, requirePage("profile"), validate({ body: adminBody }), async (req, res) =>
  ok(res, await assistant.reply(req.body.messages, req.staff, { token: bearerOf(req) })),
);

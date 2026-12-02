import { Router } from "express";
import { requireStaff, requirePage, requireRole } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { authLimiter } from "../../middlewares/rateLimit.js";
import { loginBody, updateProfileBody, changePasswordBody } from "../auth/auth.validation.js";
import * as ctrl from "./staff.controller.js";
import { myActivity } from "../audit/audit.routes.js";
import { audit } from "../audit/audit.service.js";
import { ROLES } from "../../constants/roles.js";
import { ok, created, noContent } from "../../utils/response.js";
import * as staffService from "./staff.service.js";

// Mount tại /admin
const router = Router();

/**
 * @openapi
 * /admin/auth/login:
 *   post:
 *     tags: [Admin · Auth]
 *     summary: Đăng nhập nhân viên (set cookie lbx_adm_rt)
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               email: { type: string, example: owner@lbxhobby.vn }
 *               password: { type: string, example: admin123 }
 *     responses:
 *       200: { description: "{ data: { accessToken, user: Staff & { pages } } }" }
 *       401: { description: INVALID_CREDENTIALS }
 *       403: { description: ACCOUNT_DISABLED }
 */
router.post("/auth/login", authLimiter, validate({ body: loginBody }), ctrl.login);

/**
 * @openapi
 * /admin/auth/refresh:
 *   post:
 *     tags: [Admin · Auth]
 *     summary: Cấp access token mới từ cookie lbx_adm_rt
 *     responses:
 *       200: { description: "{ data: { accessToken, user } }" }
 * /admin/auth/logout:
 *   post:
 *     tags: [Admin · Auth]
 *     security: [{ bearerAuth: [] }]
 *     summary: Đăng xuất
 *     responses:
 *       204: { description: No Content }
 */
router.post("/auth/refresh", ctrl.refresh);
router.post("/auth/logout", requireStaff, ctrl.logout);

/**
 * @openapi
 * /admin/auth/impersonate:
 *   post:
 *     tags: [Admin · Auth]
 *     security: [{ bearerAuth: [] }]
 *     summary: (Owner) Đăng nhập thay một nhân viên khác; nhật ký ghi "NV (qua Owner)"
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { staffId: { type: string } } }
 *     responses:
 *       200: { description: "{ data: { accessToken, user: Staff & { pages, impersonatedBy } } }" }
 *       403: { description: FORBIDDEN (không phải owner) }
 * /admin/auth/unimpersonate:
 *   post:
 *     tags: [Admin · Auth]
 *     security: [{ bearerAuth: [] }]
 *     summary: Thoát đăng nhập thay, quay về tài khoản owner
 *     responses:
 *       200: { description: "{ data: { accessToken, user } }" }
 */
router.post("/auth/impersonate", requireStaff, requireRole("owner"), validate({ body: staffService.impersonateBody }), ctrl.impersonate);
router.post("/auth/unimpersonate", requireStaff, ctrl.unimpersonate);

/**
 * @openapi
 * /admin/me:
 *   get:
 *     tags: [Admin · Hồ sơ]
 *     security: [{ bearerAuth: [] }]
 *     summary: Nhân viên đang đăng nhập + danh sách trang được phép
 *     responses:
 *       200: { description: "{ data: Staff & { pages: AdminPage[] } }" }
 *   patch:
 *     tags: [Admin · Hồ sơ]
 *     security: [{ bearerAuth: [] }]
 *     summary: Cập nhật tên / số điện thoại
 *     responses:
 *       200: { description: "{ data: Staff }" }
 * /admin/me/password:
 *   patch:
 *     tags: [Admin · Hồ sơ]
 *     security: [{ bearerAuth: [] }]
 *     summary: Đổi mật khẩu
 *     responses:
 *       204: { description: No Content }
 * /admin/roles:
 *   get:
 *     tags: [Admin · Hồ sơ]
 *     security: [{ bearerAuth: [] }]
 *     summary: Ma trận phân quyền theo vai trò
 *     responses:
 *       200: { description: "{ data: { [role]: { label, pages } } }" }
 */
router.get("/me", requireStaff, requirePage("profile"), ctrl.getMe);
router.patch("/me", requireStaff, requirePage("profile"), validate({ body: updateProfileBody }), ctrl.updateMe);
router.patch("/me/password", requireStaff, requirePage("profile"), validate({ body: changePasswordBody }), ctrl.changePassword);
router.get("/roles", requireStaff, requirePage("profile"), ctrl.getRoles);

/**
 * @openapi
 * /admin/me/activity:
 *   get:
 *     tags: [Admin · Hồ sơ]
 *     security: [{ bearerAuth: [] }]
 *     summary: Thao tác gần đây của chính mình
 *     parameters: [{ in: query, name: limit, schema: { type: integer, default: 20 } }]
 *     responses:
 *       200: { description: "{ data: AuditLog[] }" }
 */
router.get("/me/activity", requireStaff, requirePage("profile"), myActivity);

/* ───── Quản lý nhân viên: mount tại /admin/staff (API.md §7.14) ───── */
export const manageRouter = Router();
manageRouter.use(requireStaff, requirePage("staff"));
const T = "Nhân viên"; // chuỗi audit giống admin/app/(panel)/nhan-vien/page.tsx
const label = (s) => `${s.name} · ${ROLES[s.role].label}${s.active ? "" : " · tạm khóa"}`;

/**
 * @openapi
 * /admin/staff:
 *   get:
 *     tags: [Admin · Nhân viên]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: "{ data: Staff[] }" }
 *   post:
 *     tags: [Admin · Nhân viên]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               email: { type: string }
 *               phone: { type: string }
 *               role: { type: string, enum: [owner, manager, sales, warehouse, editor] }
 *               active: { type: boolean }
 *               password: { type: string }
 *     responses:
 *       201: { description: Created }
 *       409: { description: CONFLICT (email đã dùng) }
 * /admin/staff/{id}:
 *   patch:
 *     tags: [Admin · Nhân viên]
 *     security: [{ bearerAuth: [] }]
 *     summary: Sửa tên / SĐT / vai trò / khóa. Không tự khóa, không tự đổi vai trò, luôn còn ≥ 1 owner hoạt động
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses:
 *       200: { description: OK }
 *       409: { description: CONFLICT }
 * /admin/staff/{id}/reset-password:
 *   post:
 *     tags: [Admin · Nhân viên]
 *     security: [{ bearerAuth: [] }]
 *     summary: Đặt lại mật khẩu, thu hồi các phiên đăng nhập
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses:
 *       204: { description: No Content }
 */
manageRouter.get("/", async (_req, res) => ok(res, await staffService.list()));
manageRouter.post("/", validate({ body: staffService.createBody }), async (req, res) => {
  const s = await staffService.create(req.body);
  await audit(req, "Thêm nhân viên", T, label(s));
  created(res, s.toJSON());
});
manageRouter.patch("/:id", validate({ params: staffService.idParams, body: staffService.updateBody }), async (req, res) => {
  const s = await staffService.update(req.params.id, req.body, req.staff);
  await audit(req, "Cập nhật nhân viên", T, label(s));
  ok(res, s.toJSON());
});
manageRouter.post("/:id/reset-password", validate({ params: staffService.idParams, body: staffService.resetBody }), async (req, res) => {
  const s = await staffService.resetPassword(req.params.id, req.body.password);
  await audit(req, "Đặt lại mật khẩu", T, s.name);
  noContent(res);
});

export default router;

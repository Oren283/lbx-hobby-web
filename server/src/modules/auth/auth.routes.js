import { Router } from "express";
import { validate } from "../../middlewares/validate.js";
import { authLimiter } from "../../middlewares/rateLimit.js";
import { registerBody, loginBody, googleBody, forgotBody, verifyCodeBody, resetBody } from "./auth.validation.js";
import * as ctrl from "./auth.controller.js";

const router = Router();

/**
 * @openapi
 * /auth/register:
 *   post:
 *     tags: [Auth (khách hàng)]
 *     summary: Đăng ký tài khoản khách hàng
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email, password]
 *             properties:
 *               name: { type: string, example: Minh Cường }
 *               email: { type: string, example: khach@lbxhobby.vn }
 *               phone: { type: string, example: "0364716708" }
 *               password: { type: string, example: "12345678" }
 *     responses:
 *       201: { description: "{ data: { accessToken, user } } và set cookie lbx_rt" }
 *       409: { description: EMAIL_TAKEN }
 */
router.post("/register", authLimiter, validate({ body: registerBody }), ctrl.register);

/**
 * @openapi
 * /auth/google:
 *   post:
 *     tags: [Auth (khách hàng)]
 *     summary: Đăng nhập / đăng ký bằng Google (Firebase ID token)
 *     description: Tạo tài khoản nếu email chưa có, liên kết nếu email đã đăng ký. Cần FIREBASE_PROJECT_ID.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { type: object, required: [idToken], properties: { idToken: { type: string } } }
 *     responses:
 *       200: { description: "Đã có tài khoản: { data: { accessToken, user } } và set cookie lbx_rt" }
 *       201: { description: "Tài khoản mới" }
 *       401: { description: INVALID_CREDENTIALS (token sai, hết hạn, không phải Google, email chưa xác minh) }
 */
router.post("/google", authLimiter, validate({ body: googleBody }), ctrl.google);

/**
 * @openapi
 * /auth/forgot-password:
 *   post:
 *     tags: [Auth (khách hàng)]
 *     summary: Gửi mã 6 số đặt lại mật khẩu qua email
 *     description: Luôn trả 200 như nhau (không tiết lộ email có tài khoản). Mã hiệu lực 10 phút; gửi lại trong 60 giây thì bỏ qua.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { type: object, required: [email], properties: { email: { type: string } } }
 *     responses:
 *       200: { description: "{ data: { expiresInMinutes: 10, resendAfterSeconds: 60 } }" }
 */
router.post("/forgot-password", authLimiter, validate({ body: forgotBody }), ctrl.forgotPassword);

/**
 * @openapi
 * /auth/verify-reset-code:
 *   post:
 *     tags: [Auth (khách hàng)]
 *     summary: Xác thực mã 6 số trong email → phiếu đặt lại mật khẩu
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, code]
 *             properties: { email: { type: string }, code: { type: string, example: "123456" } }
 *     responses:
 *       200: { description: "{ data: { resetToken, expiresInMinutes: 10 } }" }
 *       401: { description: "INVALID_CREDENTIALS (mã sai / hết hạn / đã dùng / sai quá 5 lần)" }
 */
router.post("/verify-reset-code", authLimiter, validate({ body: verifyCodeBody }), ctrl.verifyResetCode);

/**
 * @openapi
 * /auth/reset-password:
 *   post:
 *     tags: [Auth (khách hàng)]
 *     summary: Đặt mật khẩu mới bằng phiếu từ /auth/verify-reset-code, rồi đăng nhập luôn
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, resetToken, newPassword]
 *             properties: { email: { type: string }, resetToken: { type: string }, newPassword: { type: string } }
 *     responses:
 *       200: { description: "{ data: { accessToken, user } } và set cookie lbx_rt; mọi phiên cũ bị đăng xuất" }
 *       401: { description: "INVALID_CREDENTIALS (phiếu sai / hết hạn / đã dùng)" }
 */
router.post("/reset-password", authLimiter, validate({ body: resetBody }), ctrl.resetPassword);

/**
 * @openapi
 * /auth/login:
 *   post:
 *     tags: [Auth (khách hàng)]
 *     summary: Đăng nhập khách hàng
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               email: { type: string, example: khach@lbxhobby.vn }
 *               password: { type: string, example: "12345678" }
 *     responses:
 *       200: { description: "{ data: { accessToken, user } }" }
 *       401: { description: INVALID_CREDENTIALS }
 */
router.post("/login", authLimiter, validate({ body: loginBody }), ctrl.login);

/**
 * @openapi
 * /auth/refresh:
 *   post:
 *     tags: [Auth (khách hàng)]
 *     summary: Cấp access token mới từ cookie lbx_rt (xoay vòng cookie)
 *     responses:
 *       200: { description: "{ data: { accessToken, user } }" }
 *       401: { description: UNAUTHENTICATED }
 */
router.post("/refresh", ctrl.refresh);

/**
 * @openapi
 * /auth/logout:
 *   post:
 *     tags: [Auth (khách hàng)]
 *     summary: Đăng xuất, thu hồi refresh token
 *     responses:
 *       204: { description: No Content }
 */
router.post("/logout", ctrl.logout);

export default router;

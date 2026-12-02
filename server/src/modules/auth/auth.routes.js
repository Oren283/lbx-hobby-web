import { Router } from "express";
import { validate } from "../../middlewares/validate.js";
import { authLimiter } from "../../middlewares/rateLimit.js";
import { registerBody, loginBody } from "./auth.validation.js";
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

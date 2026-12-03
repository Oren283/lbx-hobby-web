// Đăng ký / đăng nhập khách hàng (realm "customer"), API.md §6.1.
import { Customer } from "../customers/customer.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { ok, created, noContent } from "../../utils/response.js";
import { startSession, rotateSession, endSession, revokeAll } from "./session.service.js";
import { verifyGoogleIdToken } from "../../config/firebase.js";
import { requestCode, verifyCode, resetWithToken, CODE_TTL_MIN, RESEND_AFTER_SEC } from "./passwordReset.service.js";

export async function register(req, res) {
  const { name, email, phone, password } = req.body;
  if (await Customer.exists({ email })) throw new ApiError("EMAIL_TAKEN");

  const customer = new Customer({ name, email, phone });
  await customer.setPassword(password);
  await customer.save();

  const accessToken = await startSession(req, res, "customer", customer);
  created(res, { accessToken, user: customer.toUser() });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const customer = await Customer.findOne({ email }).select("+passwordHash");
  if (customer && !customer.passwordHash) throw new ApiError("INVALID_CREDENTIALS", "Tài khoản này đăng nhập bằng Google. Hãy bấm \"Đăng nhập với Google\".");
  if (!customer || !(await customer.checkPassword(password))) throw new ApiError("INVALID_CREDENTIALS");

  const accessToken = await startSession(req, res, "customer", customer);
  ok(res, { accessToken, user: customer.toUser() });
}

/**
 * POST /auth/google: đăng nhập / đăng ký bằng Google (Firebase ID token).
 * Tìm theo googleUid, rồi theo email (Google đã xác minh) để liên kết tài khoản có sẵn; chưa có thì tạo mới không mật khẩu.
 */
export async function google(req, res) {
  const g = await verifyGoogleIdToken(req.body.idToken);
  let customer = (await Customer.findOne({ googleUid: g.uid })) ?? (await Customer.findOne({ email: g.email }).select("+googleUid"));
  let isNew = false;
  if (!customer) {
    customer = new Customer({ name: g.name || g.email.split("@")[0], email: g.email, googleUid: g.uid });
    isNew = true;
    await customer.save();
  } else if (!customer.googleUid) {
    customer.googleUid = g.uid;
    await customer.save();
  }
  const accessToken = await startSession(req, res, "customer", customer);
  (isNew ? created : ok)(res, { accessToken, user: customer.toUser() });
}

/** POST /auth/forgot-password: luôn 200 như nhau, không tiết lộ email có tài khoản hay không. */
export async function forgotPassword(req, res) {
  await requestCode(req.body.email);
  ok(res, { expiresInMinutes: CODE_TTL_MIN, resendAfterSeconds: RESEND_AFTER_SEC });
}

/** POST /auth/verify-reset-code: đúng mã → { resetToken } cho bước đặt mật khẩu mới. */
export async function verifyResetCode(req, res) {
  ok(res, { resetToken: await verifyCode(req.body.email, req.body.code), expiresInMinutes: CODE_TTL_MIN });
}

/** POST /auth/reset-password: phiếu hợp lệ → đặt mật khẩu mới, đăng xuất mọi phiên cũ, đăng nhập luôn. */
export async function resetPassword(req, res) {
  const { email, resetToken, newPassword } = req.body;
  const customer = await resetWithToken(email, resetToken, newPassword);
  await revokeAll("customer", customer._id);
  const accessToken = await startSession(req, res, "customer", customer);
  ok(res, { accessToken, user: customer.toUser() });
}

export async function refresh(req, res) {
  const { userId } = await rotateSession(req, "customer");
  const customer = await Customer.findById(userId);
  if (!customer) throw new ApiError("UNAUTHENTICATED");

  const accessToken = await startSession(req, res, "customer", customer);
  ok(res, { accessToken, user: customer.toUser() });
}

export async function logout(req, res) {
  await endSession(req, res, "customer");
  noContent(res);
}

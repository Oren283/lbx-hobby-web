// Đăng ký / đăng nhập khách hàng (realm "customer"), API.md §6.1.
import { Customer } from "../customers/customer.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { ok, created, noContent } from "../../utils/response.js";
import { startSession, rotateSession, endSession } from "./session.service.js";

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
  if (!customer || !(await customer.checkPassword(password))) throw new ApiError("INVALID_CREDENTIALS");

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

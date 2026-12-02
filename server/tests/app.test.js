// Kiểm thử API bằng supertest + node:test (không cần MongoDB cho các case dưới).
// Chạy: npm test
process.env.NODE_ENV = "test";
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/lbx-hobby-test";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";

import { test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

const { default: app } = await import("../src/app.js");

test("GET /api/v1/health → 200 + X-Request-Id", async () => {
  const res = await request(app).get("/api/v1/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.data.status, "ok");
  assert.ok(res.headers["x-request-id"]);
});

test("route không tồn tại → 404 NOT_FOUND theo envelope lỗi", async () => {
  const res = await request(app).get("/api/v1/khong-co");
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, "NOT_FOUND");
});

test("POST /auth/register sai dữ liệu → 400 VALIDATION_ERROR kèm fields", async () => {
  const res = await request(app).post("/api/v1/auth/register").send({ name: "", email: "abc", password: "123" });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, "VALIDATION_ERROR");
  assert.equal(res.body.error.details.fields.email, "Email không hợp lệ.");
  assert.equal(res.body.error.details.fields.password, "Mật khẩu tối thiểu 8 ký tự.");
});

test("JSON hỏng → 400 BAD_REQUEST", async () => {
  const res = await request(app).post("/api/v1/auth/login").set("Content-Type", "application/json").send("{bad");
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, "BAD_REQUEST");
});

test("GET /me không có token → 401 UNAUTHENTICATED", async () => {
  const res = await request(app).get("/api/v1/me");
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, "UNAUTHENTICATED");
});

test("token khách hàng không dùng được cho /admin → 401", async () => {
  const { signAccessToken } = await import("../src/utils/tokens.js");
  const token = signAccessToken("customer", { sub: "65a000000000000000000000" });
  const res = await request(app).get("/api/v1/admin/products").set("Authorization", `Bearer ${token}`);
  assert.equal(res.status, 401);
});

test("helmet đặt header bảo mật, không lộ X-Powered-By", async () => {
  const res = await request(app).get("/api/v1/health");
  assert.ok(res.headers["x-content-type-options"]);
  assert.equal(res.headers["x-powered-by"], undefined);
});

test("Swagger JSON có tài liệu các route", async () => {
  const res = await request(app).get("/api-docs.json");
  assert.equal(res.status, 200);
  assert.ok(res.body.paths["/products"]);
  assert.ok(res.body.paths["/admin/auth/login"]);
});

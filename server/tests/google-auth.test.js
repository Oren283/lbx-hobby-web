// Đăng nhập Google (Firebase ID token) trên DB riêng. Token do test tự ký bằng khóa sinh tại chỗ thay cho khóa của Google.
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-google";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";
process.env.FIREBASE_PROJECT_ID = "lbx-test";

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";

const { default: app } = await import("../src/app.js");
const { Customer } = await import("../src/modules/customers/customer.model.js");
const { setFirebaseKeysForTest } = await import("../src/config/firebase.js");

let dbOk = true;
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 1500 });
} catch {
  dbOk = false;
}

const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
setFirebaseKeysForTest(createLocalJWKSet({ keys: [jwk] }));

/** ID token kiểu Firebase; override để làm token sai. */
const idToken = (claims = {}, { project = "lbx-test", key = privateKey, exp = "1h" } = {}) =>
  new SignJWT({ email_verified: true, firebase: { sign_in_provider: "google.com" }, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(`https://securetoken.google.com/${project}`)
    .setAudience(project)
    .setSubject(claims.sub ?? "uid-1")
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(key);

const google = async (token) => request(app).post("/api/v1/auth/google").send({ idToken: token });

describe("đăng nhập Google (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  before(async () => {
    await mongoose.connection.db.dropDatabase();
    await Customer.createIndexes(); // dropDatabase xóa cả index unique email / googleUid
  });
  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
  });

  test("lần đầu → tạo tài khoản không mật khẩu (201) + cookie; lần sau → 200 cùng tài khoản", async () => {
    const r = await google(await idToken({ sub: "uid-new", email: "Moi@Gmail.com", name: "Người Mới" }));
    assert.equal(r.status, 201);
    assert.deepEqual([r.body.data.user.name, r.body.data.user.email], ["Người Mới", "moi@gmail.com"]);
    assert.ok(r.body.data.accessToken);
    assert.match(String(r.headers["set-cookie"]), /lbx_rt=/);

    const again = await google(await idToken({ sub: "uid-new", email: "moi@gmail.com", name: "Tên khác" }));
    assert.equal(again.status, 200);
    assert.equal(again.body.data.user.id, r.body.data.user.id);
    assert.equal(await Customer.countDocuments(), 1);

    // Tài khoản Google chưa có mật khẩu: đăng nhập bằng mật khẩu → báo dùng Google
    const pw = await request(app).post("/api/v1/auth/login").send({ email: "moi@gmail.com", password: "12345678" });
    assert.equal(pw.status, 401);
    assert.match(pw.body.error.message, /Google/);

    // /me báo chưa có mật khẩu; đặt mật khẩu lần đầu không cần mật khẩu cũ
    const auth = { Authorization: `Bearer ${again.body.data.accessToken}` };
    assert.equal((await request(app).get("/api/v1/me").set(auth)).body.data.hasPassword, false);
    assert.equal((await request(app).patch("/api/v1/me/password").set(auth).send({ newPassword: "matkhau123" })).status, 204);
    assert.equal((await request(app).post("/api/v1/auth/login").send({ email: "moi@gmail.com", password: "matkhau123" })).status, 200);
  });

  test("email đã đăng ký bằng mật khẩu → liên kết Google, giữ mật khẩu", async () => {
    const c = new Customer({ name: "Có Sẵn", email: "cosan@gmail.com" });
    await c.setPassword("12345678");
    await c.save();
    const r = await google(await idToken({ sub: "uid-cosan", email: "cosan@gmail.com", name: "Google Name" }));
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.data.user.id, r.body.data.user.name], [String(c._id), "Có Sẵn"]);
    assert.equal((await Customer.findById(c._id).select("+googleUid")).googleUid, "uid-cosan");
    assert.equal((await request(app).post("/api/v1/auth/login").send({ email: "cosan@gmail.com", password: "12345678" })).status, 200);
  });

  test("token không hợp lệ → 401", async () => {
    const { privateKey: other } = await generateKeyPair("RS256");
    const bad = [
      await idToken({ email: "x@gmail.com" }, { key: other }), // sai chữ ký
      await idToken({ email: "x@gmail.com" }, { project: "project-khac" }), // khác project
      await idToken({ email: "x@gmail.com" }, { exp: Math.floor(Date.now() / 1000) - 60 }), // hết hạn
      await idToken({ email: "x@gmail.com", email_verified: false }),
      await idToken({ email: "x@gmail.com", firebase: { sign_in_provider: "password" } }),
      "khong-phai-jwt",
    ];
    for (const t of bad) assert.equal((await google(t)).status, 401);
    assert.equal((await request(app).post("/api/v1/auth/google").send({})).status, 400);
    assert.equal(await Customer.countDocuments({ email: "x@gmail.com" }), 0);
  });
});

// Quên mật khẩu: gửi mã qua email → xác thực mã → đặt mật khẩu mới (DB riêng).
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-reset";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";

const { default: app } = await import("../src/app.js");
const { Customer } = await import("../src/modules/customers/customer.model.js");
const { PasswordReset } = await import("../src/modules/auth/passwordReset.model.js");
const { sentMails } = await import("../src/config/mailer.js");

let dbOk = true;
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 1500 });
} catch {
  dbOk = false;
}

const A = "/api/v1/auth";
const forgot = (email) => request(app).post(`${A}/forgot-password`).send({ email });
const verify = (body) => request(app).post(`${A}/verify-reset-code`).send(body);
const reset = (body) => request(app).post(`${A}/reset-password`).send(body);
const codeIn = (mail) => /\b(\d{6})\b/.exec(mail.subject)[1];
/** Cho phép gửi lại ngay (bỏ thời gian chờ 60 giây). */
const skipCooldown = () => PasswordReset.collection.updateMany({}, { $set: { updatedAt: new Date(Date.now() - 61_000) } });

describe("quên mật khẩu (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  before(async () => {
    await mongoose.connection.db.dropDatabase();
    const c = new Customer({ name: "Khách <b>", email: "quen@t.vn" });
    await c.setPassword("matkhaucu1");
    await c.save();
  });
  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
  });

  test("email không có tài khoản: trả về y hệt, không gửi mail", async () => {
    const yes = await forgot("quen@t.vn");
    const no = await forgot("khongco@t.vn");
    assert.equal(yes.status, 200);
    assert.deepEqual(no.body, yes.body);
    assert.deepEqual(yes.body.data, { expiresInMinutes: 10, resendAfterSeconds: 60 });
    assert.equal(sentMails.filter((m) => m.to === "khongco@t.vn").length, 0);
    assert.equal(sentMails.filter((m) => m.to === "quen@t.vn").length, 1);
    assert.match(sentMails.at(-1).text, /Mã đặt lại mật khẩu của bạn là: \d{6}/);
    // Gửi lại trong 60 giây → không gửi thêm
    await forgot("quen@t.vn");
    assert.equal(sentMails.filter((m) => m.to === "quen@t.vn").length, 1);
  });

  test("xác thực mã trước (mã sai / sai định dạng), rồi mới đặt mật khẩu bằng phiếu; đăng nhập luôn, phiên cũ bị đăng xuất", async () => {
    const old = await request(app).post(`${A}/login`).send({ email: "quen@t.vn", password: "matkhaucu1" });
    const oldCookie = old.headers["set-cookie"];
    await skipCooldown();
    await forgot("quen@t.vn");
    const code = codeIn(sentMails.at(-1));
    const wrong = code === "000000" ? "111111" : "000000";

    assert.equal((await verify({ email: "quen@t.vn", code: "12ab" })).body.error.details.fields.code, "Mã xác thực gồm 6 chữ số.");
    const bad = await verify({ email: "quen@t.vn", code: wrong });
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error.details.fields.code, "Mã xác thực không đúng hoặc đã hết hạn.");
    assert.equal((await verify({ email: "khongco@t.vn", code })).status, 401);

    // Chưa xác thực thì không đặt được mật khẩu
    assert.equal((await reset({ email: "quen@t.vn", resetToken: "doan-bua", newPassword: "matkhaumoi1" })).status, 401);

    const v = await verify({ email: "QUEN@t.vn", code });
    assert.equal(v.status, 200);
    const { resetToken } = v.body.data;
    assert.ok(resetToken);
    assert.equal((await verify({ email: "quen@t.vn", code })).status, 401); // mã đã đổi thành phiếu, không xác thực lại được

    // Mật khẩu mới không hợp lệ → phiếu vẫn còn dùng được
    assert.equal((await reset({ email: "quen@t.vn", resetToken, newPassword: "ngan" })).status, 400);
    const ok = await reset({ email: "quen@t.vn", resetToken, newPassword: "matkhaumoi1" });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.data.accessToken);
    assert.match(String(ok.headers["set-cookie"]), /lbx_rt=/);
    assert.equal((await request(app).post(`${A}/login`).send({ email: "quen@t.vn", password: "matkhaucu1" })).status, 401);
    assert.equal((await request(app).post(`${A}/login`).send({ email: "quen@t.vn", password: "matkhaumoi1" })).status, 200);
    assert.equal((await request(app).post(`${A}/refresh`).set("Cookie", oldCookie)).status, 401); // phiên cũ đã bị thu hồi
    assert.equal((await reset({ email: "quen@t.vn", resetToken, newPassword: "matkhaumoi2" })).status, 401); // phiếu dùng 1 lần
  });

  test("sai 5 lần → hủy mã; hết hạn → từ chối; gửi mã mới hủy phiếu cũ; tên trong email được escape", async () => {
    await skipCooldown();
    await forgot("quen@t.vn");
    const code = codeIn(sentMails.at(-1));
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) assert.equal((await verify({ email: "quen@t.vn", code: wrong })).status, 401);
    const fifth = await verify({ email: "quen@t.vn", code: wrong });
    assert.match(fifth.body.error.message, /quá nhiều lần/);
    assert.equal((await verify({ email: "quen@t.vn", code })).status, 401); // mã đúng cũng không dùng được nữa

    await forgot("quen@t.vn"); // đã xóa mã nên gửi lại được ngay
    const code2 = codeIn(sentMails.at(-1));
    const { resetToken } = (await verify({ email: "quen@t.vn", code: code2 })).body.data;
    await skipCooldown();
    await forgot("quen@t.vn"); // xin mã mới → phiếu cũ mất hiệu lực, mã mới xác thực được
    assert.equal((await reset({ email: "quen@t.vn", resetToken, newPassword: "matkhaumoi3" })).status, 401);
    const code3 = codeIn(sentMails.at(-1));
    await PasswordReset.collection.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await verify({ email: "quen@t.vn", code: code3 })).status, 401); // hết hạn

    const { escapeHtml } = await import("../src/utils/html.js");
    assert.equal(escapeHtml("Khách <b>"), "Khách &lt;b&gt;");
  });
});

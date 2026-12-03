// Quên mật khẩu bằng mã gửi qua email, 3 bước: gửi mã → xác thực mã → đặt mật khẩu mới (API.md §6.1, §8.11).
import crypto from "node:crypto";
import { Customer } from "../customers/customer.model.js";
import { PasswordReset } from "./passwordReset.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { randomToken, sha256 } from "../../utils/tokens.js";
import { sendMail, smtpEnabled } from "../../config/mailer.js";
import { env } from "../../config/env.js";
import { escapeHtml } from "../../utils/html.js";

export const CODE_TTL_MIN = 10;
export const RESEND_AFTER_SEC = 60;
export const MAX_ATTEMPTS = 5;

const hashCode = (customerId, code) => sha256(`${customerId}:${code}`);

/**
 * Gửi mã 6 số tới email. Không tiết lộ email có tài khoản hay không: luôn trả về như nhau.
 * Gửi lại trong RESEND_AFTER_SEC giây thì bỏ qua (không gửi thêm).
 */
export async function requestCode(email) {
  const customer = await Customer.findOne({ email });
  if (!customer) return;
  const prev = await PasswordReset.findOne({ customerId: customer._id });
  if (prev && Date.now() - prev.updatedAt.getTime() < RESEND_AFTER_SEC * 1000) return;

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  await PasswordReset.findOneAndUpdate(
    { customerId: customer._id },
    // Mã mới thay mã cũ và hủy phiếu đặt lại (nếu có) của lần trước
    { $set: { codeHash: hashCode(customer._id, code), attempts: 0, expiresAt: new Date(Date.now() + CODE_TTL_MIN * 60_000) }, $unset: { resetTokenHash: 1 } },
    { upsert: true },
  );

  // Dev chưa có SMTP: in mã ra console để thử được (không bao giờ ở production)
  if (!smtpEnabled && !env.isProd && !env.isTest) console.log(`🔑 [dev] Mã đặt lại mật khẩu cho ${email}: ${code}`);

  try {
    await sendMail({
      to: customer.email,
      subject: `${code} là mã đặt lại mật khẩu LBX HOBBY`,
      text: `Xin chào ${customer.name},\n\nMã đặt lại mật khẩu của bạn là: ${code}\nMã có hiệu lực trong ${CODE_TTL_MIN} phút. Nếu bạn không yêu cầu, hãy bỏ qua email này.\n\nLBX HOBBY`,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#222">
  <p>Xin chào ${escapeHtml(customer.name)},</p>
  <p>Mã đặt lại mật khẩu tài khoản LBX HOBBY của bạn là:</p>
  <p style="font-size:30px;font-weight:bold;letter-spacing:6px;margin:16px 0">${code}</p>
  <p>Mã có hiệu lực trong ${CODE_TTL_MIN} phút. Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này, mật khẩu của bạn vẫn giữ nguyên.</p>
  <p>LBX HOBBY</p>
</div>`,
    });
  } catch (e) {
    // Gửi lỗi → xóa mã để khách gửi lại ngay được
    await PasswordReset.deleteOne({ customerId: customer._id });
    console.error("[mail] Không gửi được mã đặt lại mật khẩu:", e.message);
    throw new ApiError("INTERNAL", "Không gửi được email, vui lòng thử lại sau.");
  }
}

/**
 * Bước 2: kiểm tra mã. Đúng → trả phiếu đặt lại (resetToken) cho bước 3; mã không dùng lại được nữa.
 * Sai quá MAX_ATTEMPTS lần thì mã bị hủy.
 */
export async function verifyCode(email, code) {
  const invalid = () => new ApiError("INVALID_CREDENTIALS", "Mã xác thực không đúng hoặc đã hết hạn.", { fields: { code: "Mã xác thực không đúng hoặc đã hết hạn." } });
  const customer = await Customer.findOne({ email });
  if (!customer) throw invalid();
  const reset = await PasswordReset.findOne({ customerId: customer._id });
  if (!reset || reset.expiresAt < new Date() || reset.resetTokenHash) throw invalid();

  if (!crypto.timingSafeEqual(Buffer.from(reset.codeHash), Buffer.from(hashCode(customer._id, code)))) {
    // Tăng đếm nguyên tử; hết lượt thì xóa mã
    const r = await PasswordReset.findOneAndUpdate({ _id: reset._id }, { $inc: { attempts: 1 } }, { new: true });
    if (!r || r.attempts >= MAX_ATTEMPTS) {
      await PasswordReset.deleteOne({ _id: reset._id });
      throw new ApiError("INVALID_CREDENTIALS", "Nhập sai quá nhiều lần, vui lòng gửi lại mã mới.", { fields: { code: "Nhập sai quá nhiều lần, vui lòng gửi lại mã mới." } });
    }
    throw invalid();
  }

  // Đổi mã thành phiếu (điều kiện resetTokenHash chưa có → chỉ một yêu cầu thắng)
  const resetToken = randomToken();
  const r = await PasswordReset.updateOne(
    { _id: reset._id, resetTokenHash: { $exists: false } },
    { $set: { resetTokenHash: sha256(resetToken), expiresAt: new Date(Date.now() + CODE_TTL_MIN * 60_000) } },
  );
  if (!r.modifiedCount) throw invalid();
  return resetToken;
}

/** Bước 3: đặt mật khẩu mới bằng phiếu từ bước 2 (dùng 1 lần). → customer (để đăng nhập luôn). */
export async function resetWithToken(email, resetToken, newPassword) {
  const expired = () => new ApiError("INVALID_CREDENTIALS", "Phiên đặt lại mật khẩu đã hết hạn, vui lòng làm lại từ đầu.");
  const customer = await Customer.findOne({ email }).select("+passwordHash");
  if (!customer) throw expired();
  // Xóa phiếu trước (dùng 1 lần), rồi đổi mật khẩu
  const used = await PasswordReset.findOneAndDelete({ customerId: customer._id, resetTokenHash: sha256(resetToken), expiresAt: { $gt: new Date() } });
  if (!used) throw expired();
  await customer.setPassword(newPassword);
  await customer.save();
  return customer;
}

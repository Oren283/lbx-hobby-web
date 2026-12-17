import nodemailer from "nodemailer";
import { env } from "./env.js";

export const smtpEnabled = Boolean(env.SMTP_HOST);

// Không có SMTP (dev) hoặc đang chạy test: dùng jsonTransport, không gửi email thật.
const transporter = smtpEnabled && !env.isTest
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : nodemailer.createTransport({ jsonTransport: true });

/** Chỉ khi chạy test: các email đã gửi, để test đọc nội dung (vd. mã đặt lại mật khẩu). */
export const sentMails = [];

export async function sendMail({ to, subject, html, text }) {
  if (env.isTest) sentMails.push({ to, subject, text });
  const info = await transporter.sendMail({ from: env.MAIL_FROM, to, subject, html, text });
  if (!smtpEnabled && !env.isTest) console.log(`📧 [mail:dev] to=${to} subject="${subject}"`);
  return info;
}

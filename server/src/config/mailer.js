import nodemailer from "nodemailer";
import { env } from "./env.js";

const smtpEnabled = Boolean(env.SMTP_HOST);

// Không có SMTP (dev): dùng jsonTransport, email chỉ được log ra console.
const transporter = smtpEnabled
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : nodemailer.createTransport({ jsonTransport: true });

export async function sendMail({ to, subject, html, text }) {
  const info = await transporter.sendMail({ from: env.MAIL_FROM, to, subject, html, text });
  if (!smtpEnabled && !env.isTest) console.log(`📧 [mail:dev] to=${to} subject="${subject}"`);
  return info;
}

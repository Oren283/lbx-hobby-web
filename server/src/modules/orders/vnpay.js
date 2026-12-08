// Cổng VNPay (API.md §6.5, §6.7, §8.15): tạo URL thanh toán và kiểm tra chữ ký dữ liệu VNPay trả về.
// Không có req/res, không đụng DB: chỉ ký và xác minh, theo đặc tả VNPay 2.1.0 (HMAC-SHA512).
import crypto from "node:crypto";
import { env } from "../../config/env.js";

export const vnpayEnabled = () => Boolean(env.VNPAY_TMN_CODE && env.VNPAY_HASH_SECRET);

/** Giờ Việt Nam (GMT+7) dạng yyyyMMddHHmmss, theo yêu cầu của VNPay. */
export function vnTime(d) {
  return new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 19).replace(/[-T:]/g, "");
}

/** Chuỗi để ký: sắp xếp key, encodeURIComponent, khoảng trắng thành "+" (giống code mẫu Node của VNPay). */
function signData(params) {
  return Object.keys(params)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k])).replace(/%20/g, "+")}`)
    .join("&");
}

const hmac = (data) => crypto.createHmac("sha512", env.VNPAY_HASH_SECRET).update(Buffer.from(data, "utf-8")).digest("hex");

/** Mỗi lần thanh toán một vnp_TxnRef riêng (VNPay không nhận lại mã đã dùng), vd. "WEB13533T1765170000000". */
export const txnRefFor = (code, ms) => `${code}T${ms}`;
export const codeFromTxnRef = (ref) => /^(WEB\d+)T\d+$/.exec(String(ref ?? ""))?.[1];

/** VNPay cần IPv4; khi chạy local, Express báo "::1" hoặc "::ffff:127.0.0.1". */
export function normalizeIp(ip) {
  const s = String(ip ?? "").replace(/^::ffff:/, "");
  return !s || s === "::1" ? "127.0.0.1" : s;
}

/** URL chuyển khách sang trang thanh toán VNPay, hết hạn sau 15 phút. */
export function buildPayUrl({ code, amount, ip, now = new Date() }) {
  const params = {
    vnp_Version: "2.1.0",
    vnp_Command: "pay",
    vnp_TmnCode: env.VNPAY_TMN_CODE,
    vnp_Locale: "vn",
    vnp_CurrCode: "VND",
    vnp_TxnRef: txnRefFor(code, now.getTime()),
    vnp_OrderInfo: `Thanh toan don hang ${code}`,
    vnp_OrderType: "other",
    vnp_Amount: Math.round(amount * 100),
    vnp_ReturnUrl: `${env.VNPAY_RETURN_URL.replace(/\/$/, "")}/${code}`,
    vnp_IpAddr: normalizeIp(ip),
    vnp_CreateDate: vnTime(now),
    vnp_ExpireDate: vnTime(new Date(now.getTime() + 15 * 60_000)),
  };
  const data = signData(params);
  return `${env.VNPAY_URL}?${data}&vnp_SecureHash=${hmac(data)}`;
}

/** Ký một bộ tham số như VNPay ký (dùng cho test giả lập VNPay gọi về). */
export const signParams = (params) => hmac(signData(params));

/** Kiểm tra vnp_SecureHash trên query VNPay gửi về (return URL hoặc IPN). */
export function verifyParams(query) {
  if (!vnpayEnabled() || !query || typeof query.vnp_SecureHash !== "string") return false;
  const params = {};
  for (const [k, v] of Object.entries(query)) {
    if (!k.startsWith("vnp_") || k === "vnp_SecureHash" || k === "vnp_SecureHashType") continue;
    if (typeof v !== "string") return false; // key lặp lại (mảng) = dữ liệu giả
    params[k] = v;
  }
  const a = Buffer.from(hmac(signData(params)));
  const b = Buffer.from(query.vnp_SecureHash.toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Lý do thất bại theo vnp_ResponseCode, hiển thị cho khách. */
const RESPONSE_MESSAGE = {
  "07": "Giao dịch bị nghi ngờ gian lận.",
  "09": "Thẻ/tài khoản chưa đăng ký Internet Banking.",
  10: "Xác thực thông tin thẻ/tài khoản sai quá 3 lần.",
  11: "Đã hết thời gian chờ thanh toán.",
  12: "Thẻ/tài khoản bị khóa.",
  13: "Nhập sai mật khẩu xác thực giao dịch (OTP).",
  24: "Bạn đã hủy giao dịch.",
  51: "Tài khoản không đủ số dư.",
  65: "Tài khoản đã vượt hạn mức giao dịch trong ngày.",
  75: "Ngân hàng thanh toán đang bảo trì.",
  79: "Nhập sai mật khẩu thanh toán quá số lần quy định.",
};
export const failMessage = (rspCode) => RESPONSE_MESSAGE[rspCode] ?? "Giao dịch không thành công.";

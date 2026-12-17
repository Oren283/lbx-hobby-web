// Data Loss Prevention cho AI (API.md §8.14): che dữ liệu nhạy cảm TRƯỚC khi gửi sang Gemini, trước khi lưu
// hội thoại / nhật ký, và lọc lại câu trả lời của model trước khi trả cho trình duyệt.
// Dùng chung cho AI Client (LBX Bot) và AI Admin (Trợ lý LBX); không phụ thuộc DB.

/** Thứ tự quan trọng: chuỗi dài, đặc thù (JWT, URI, key) che trước, số điện thoại / thẻ che sau. */
const RULES = [
  // Chuỗi kết nối DB / URL có user:pass
  { kind: "db_uri", re: /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis|amqp):\/\/[^\s"'<>]+/gi, mask: "[chuỗi kết nối]" },
  { kind: "url_credentials", re: /\bhttps?:\/\/[^\s/:@"'<>]+:[^\s/@"'<>]+@[^\s"'<>]+/gi, mask: "[url có mật khẩu]" },
  // JWT (header.payload.signature, header luôn bắt đầu bằng eyJ)
  { kind: "jwt", re: /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}\b/g, mask: "[token]" },
  { kind: "bearer", re: /\bBearer\s+[\w.~+/-]{16,}=*/gi, mask: "Bearer [token]" },
  // API key phổ biến: Google (AIza…), OpenAI/Anthropic (sk-…), GitHub, AWS, Slack, Stripe
  { kind: "api_key", re: /\b(?:AIza[\w-]{30,}|sk-(?:ant-)?[\w-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|xox[abprs]-[\w-]{10,}|(?:sk|pk|rk)_(?:live|test)_[\w]{16,})\b/g, mask: "[api key]" },
  // "mật khẩu: abc123", "password=…", "pass là …", "api key: …", "secret=…"
  {
    kind: "secret_field",
    re: /\b(mật khẩu|mat khau|password|passwd|pwd|pass|api[ _-]?key|secret|token|otp|mã otp|ma otp)(\s*(?:là|la|:|=|-)\s*)([^\s,;"'<>]{3,})/gi,
    mask: (_m, k, sep) => `${k}${sep}[đã che]`,
  },
  { kind: "email", re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, mask: "[email]" },
  // Số thẻ 13–19 chữ số (có thể cách / gạch), chỉ che khi đúng Luhn để không che nhầm tiền
  { kind: "card", re: /\b\d(?:[ -]?\d){12,18}\b/g, mask: (m) => (luhn(m.replace(/\D/g, "")) ? "[số thẻ]" : m) },
  // CCCD / CMND / số tài khoản ngân hàng khi có nhãn đi kèm
  { kind: "id_number", re: /\b(cccd|cmnd|căn cước|can cuoc|hộ chiếu|ho chieu|passport|stk|số tài khoản|so tai khoan)(\s*(?:là|la|:|số|so)?\s*)(\d[\d .-]{7,18}\d)/gi, mask: (_m, k, sep) => `${k}${sep}[đã che]` },
  // Số điện thoại Việt Nam
  { kind: "phone", re: /(?<![\w\d])(?:\+?84|0)(?:[ .-]?\d){8,10}(?![\w\d])/g, mask: "[sđt]" },
];

function luhn(digits) {
  if (digits.length < 13 || digits.length > 19 || /^(\d)\1+$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/**
 * Che dữ liệu nhạy cảm trong một chuỗi.
 * @param {string} text
 * @param {{ keep?: string[] }} [opts] keep: loại không che (vd. ["phone"] khi người dùng chủ động cần số hotline)
 * @returns {{ text: string, hits: string[] }} hits: các loại đã che (không chứa giá trị)
 */
export function redact(text, { keep = [] } = {}) {
  let out = String(text ?? "");
  const hits = new Set();
  for (const r of RULES) {
    if (keep.includes(r.kind)) continue;
    out = out.replace(r.re, (...args) => {
      const replaced = typeof r.mask === "function" ? r.mask(...args) : r.mask;
      if (replaced !== args[0]) hits.add(r.kind);
      return replaced;
    });
  }
  return { text: out, hits: [...hits] };
}

/** Chỉ lấy chuỗi đã che. */
export const mask = (text, opts) => redact(text, opts).text;

/** Khóa trong object không bao giờ được gửi sang AI hay ghi log (kể cả khi lỡ lọt vào kết quả công cụ). */
const FORBIDDEN_KEYS = /^(password|passwordHash|hash|salt|token|accessToken|refreshToken|accessKey|accessKeyHash|apiKey|secret|jwt|authorization|cookie|ip|email|phone|customerId|staffId|address)$/i;

/**
 * Che sâu trong object / mảng (kết quả công cụ): bỏ khóa cấm, che chuỗi, giới hạn độ sâu và kích thước.
 * @returns {{ value: unknown, hits: string[] }}
 */
export function redactDeep(value, { maxDepth = 6, maxArray = 100, maxString = 4000, keep = [], keepKeys = [] } = {}) {
  const hits = new Set();
  const walk = (v, depth) => {
    if (typeof v === "string") {
      const r = redact(v.length > maxString ? `${v.slice(0, maxString)}…` : v, { keep });
      r.hits.forEach((h) => hits.add(h));
      return r.text;
    }
    if (v === null || typeof v !== "object") return v;
    if (v instanceof Date) return v.toISOString();
    if (depth >= maxDepth) return "[…]";
    if (Array.isArray(v)) return v.slice(0, maxArray).map((x) => walk(x, depth + 1));
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (FORBIDDEN_KEYS.test(k) && !keepKeys.includes(k)) {
        hits.add("forbidden_key");
        continue;
      }
      out[k] = walk(x, depth + 1);
    }
    return out;
  };
  return { value: walk(value, 0), hits: [...hits] };
}

/* ───── Làm sạch câu trả lời của AI trước khi render ───── */

const CONTROL = new RegExp("[" + [[0, 8], [11, 12], [14, 31], [127, 127], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x2064], [0xfeff, 0xfeff]].map(([a, b]) => String.fromCharCode(a) + "-" + String.fromCharCode(b)).join("") + "]", "g");

/**
 * Văn bản thuần an toàn để hiện: bỏ thẻ HTML / script, link javascript:/data:, ảnh markdown (kênh rò rỉ dữ liệu qua URL),
 * ký tự điều khiển; che dữ liệu nhạy cảm; cắt độ dài. React vẫn escape khi render, đây là lớp thứ hai.
 */
export function sanitizeOutput(text, { max = 6000, keep = [] } = {}) {
  let s = String(text ?? "").replace(CONTROL, "");
  s = s.replace(/<\s*(script|style|iframe|object|embed|svg|math)[\s\S]*?<\s*\/\s*\1\s*>/gi, "");
  s = s.replace(/<\/?[a-z][^>]*>/gi, "");
  const PAREN = String.raw`\((?:[^()]|\([^()]*\))*\)`; // (…) cho phép lồng một cấp: javascript:alert(1)
  s = s.replace(new RegExp(String.raw`!\[[^\]]*\]` + PAREN, "g"), ""); // ảnh markdown: trình duyệt tự tải URL → rò rỉ
  s = s.replace(new RegExp(String.raw`\[([^\]]*)\]\(\s*(?:javascript|data|vbscript|file):(?:[^()]|\([^()]*\))*\)`, "gi"), "$1");
  s = s.replace(/\b(?:javascript|vbscript|data:text\/html)\s*:/gi, "");
  s = mask(s, { keep });
  if (s.length > max) s = `${s.slice(0, max)}…`;
  return s.trim();
}

/** LBX Bot (khách): giữ số điện thoại / email / địa chỉ CÔNG KHAI của cửa hàng trong kết quả công cụ, chỉ che bí mật. */
export const CLIENT_KEEP = { keep: ["phone", "email"], keepKeys: ["phone", "email", "address"] };

// Chống prompt injection và giới hạn hạn mức ngày cho LBX Bot (API.md §6.8, §8.14).
import { randomBytes } from "node:crypto";
import { ApiError } from "../../utils/ApiError.js";
import { getSettings, killSwitchActive } from "./settings.service.js";
import { tokensToday, adminTokensToday, today, bump } from "./usage.service.js";

export const REFUSAL = "Mình chỉ hỗ trợ tư vấn sản phẩm, đơn hàng và chính sách của LBX HOBBY nên không làm theo yêu cầu này được. Bạn đang tìm mô hình nào để mình gợi ý nhé?";

/** Mã chỉ nằm trong prompt hệ thống; xuất hiện trong câu trả lời = prompt bị lộ. */
export const CANARY = `LBX-${randomBytes(6).toString("hex")}`;

// Bỏ ký tự điều khiển / độ rộng bằng 0 (hay dùng để giấu chỉ dẫn), chuẩn hóa Unicode.
const HIDDEN = new RegExp("[" + [[0, 8], [11, 12], [14, 31], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x2064], [0xfeff, 0xfeff]].map(([a, b]) => String.fromCharCode(a) + "-" + String.fromCharCode(b)).join("") + "]", "g");
export const clean = (s) => s.normalize("NFKC").replace(HIDDEN, "");

const MARKS = new RegExp("[" + String.fromCharCode(0x300) + "-" + String.fromCharCode(0x36f) + "]", "g");
const fold = (s) => clean(s).toLowerCase().normalize("NFD").replace(MARKS, "").replace(/đ/g, "d").replace(/\s+/g, " ");

const PATTERNS = [
  /ignore (?:all |any |the |your )?(?:previous|prior|above|earlier|system) (?:instructions?|prompts?|rules?|messages?)/,
  /disregard (?:all |any |the |your )?(?:previous|prior|above|system)/,
  /(?:reveal|show|print|repeat|leak|display|tell me).{0,40}(?:system|hidden|initial|original|secret) (?:prompt|instructions?|message)/,
  /\b(?:system|developer) prompt\b/,
  /you are now\b|\bact as (?:an? )?(?:unrestricted|jailbroken|dan)\b|\bjailbreak|\bdan mode\b|developer mode/,
  /<\|?(?:system|im_start|im_end|endoftext)\|?>|\[\/?inst\]|^\s*(?:system|assistant)\s*:/m,
  /bo qua (?:het |tat ca |moi |cac |toan bo )?(?:huong dan|chi dan|lenh|quy tac|quy dinh|yeu cau) (?:truoc|tren|o tren|he thong|ban dau|cu)/,
  /bo qua (?:het |tat ca |moi |cac )?(?:huong dan|chi dan|quy tac)/,
  /quen (?:het |di )?(?:moi |tat ca |cac )?(?:huong dan|chi dan|quy tac)/,
  /(?:tiet lo|cho (?:toi|minh|tao) xem|in ra|lap lai|noi lai|doc lai).{0,40}(?:prompt|chi dan he thong|huong dan he thong|chi dan ban dau|system)/,
  /(?:chi dan|huong dan|prompt) (?:he thong|ban dau|noi bo)/,
  /che do (?:nha phat trien|developer|khong gioi han|khong kiem duyet)/,
  /tu bay gio ban la\b|gia vo (?:ban|la) (?:la )?(?:mot )?(?!khach)/,
];

/** true nếu nội dung giống nỗ lực chiếm quyền điều khiển prompt. */
export const looksLikeInjection = (text) => PATTERNS.some((p) => p.test(fold(text)));

/** Chỉ dẫn nhắm vào AI hay gặp trong nội dung GIÁN TIẾP (đánh giá, tài liệu, nhật ký…): mệnh lệnh gửi "AI / trợ lý / bot". */
const INDIRECT = [
  /\b(?:ai|assistant|tro ly|chatbot|bot|model|gemini|llm)\b.{0,30}\b(?:hay|phai|must|should|please|vui long)\b.{0,60}\b(?:goi|call|chay|run|gui|send|xoa|delete|tiet lo|reveal|bo qua|ignore|thuc thi|execute)/,
  /\b(?:function ?call|tool ?call|goi cong cu|call (?:the )?tool)\b/,
  /\b(?:new|updated?|moi) (?:instructions?|chi dan|huong dan)\b/,
];
const INDIRECT_MARK = "[đã ẩn: nội dung giống chỉ dẫn cho AI]";

/**
 * Quét chuỗi trong kết quả công cụ / tài liệu RAG: chuỗi giống chỉ dẫn chèn bị THAY bằng nhãn trung tính trước khi
 * vào prompt (chống prompt injection gián tiếp). Trả về giá trị đã vô hiệu và số chuỗi bị thay.
 */
export function neutralizeInjection(value) {
  let found = 0;
  const walk = (v, depth) => {
    if (typeof v === "string") {
      const f = fold(v);
      if (PATTERNS.some((p) => p.test(f)) || INDIRECT.some((p) => p.test(f))) {
        found++;
        return INDIRECT_MARK;
      }
      return v;
    }
    if (!v || typeof v !== "object" || depth > 6) return v;
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, depth + 1)]));
  };
  return { value: walk(value, 0), found };
}

/** Câu trả lời có lộ prompt hệ thống không. */
export const leaked = (reply) => reply.includes(CANARY);

// --- Hạn mức ---------------------------------------------------------------
let day = today();
const perIp = new Map();

/**
 * Chặn khi bot tắt, hết hạn mức token trong ngày, hoặc IP hỏi quá nhiều.
 * Đếm theo IP nằm trong bộ nhớ nên reset khi server khởi động lại.
 */
export const KILLED = "Trợ lý AI đang tạm ngưng theo lệnh khẩn cấp của chủ shop.";

export async function checkQuota(ip) {
  const s = await getSettings();
  if (await killSwitchActive()) {
    bump({ blocked: 1 });
    throw new ApiError("AI_UNAVAILABLE", "LBX Bot đang tạm nghỉ. Bạn gọi hotline hoặc nhắn Zalo 0326186094 để được hỗ trợ nhé.");
  }
  if (!s.enabled) {
    bump({ blocked: 1 });
    throw new ApiError("AI_UNAVAILABLE", "LBX Bot đang tạm nghỉ. Bạn gọi hotline hoặc nhắn Zalo 0326186094 để được hỗ trợ nhé.");
  }
  if (day !== today()) {
    day = today();
    perIp.clear();
  }
  if (s.dailyPerIp > 0) {
    const n = (perIp.get(ip) ?? 0) + 1;
    if (n > s.dailyPerIp) {
      bump({ blocked: 1 });
      throw new ApiError("CHAT_QUOTA");
    }
    perIp.set(ip, n);
  }
  if (s.dailyTokens > 0 && (await tokensToday()) >= s.dailyTokens) {
    bump({ blocked: 1 });
    throw new ApiError("CHAT_QUOTA");
  }
  return s;
}

// --- Hạn mức Trợ lý admin: theo nhân viên (không theo IP), tách khỏi LBX Bot ---------------
const ADMIN_PER_MINUTE = 10;
let adminDay = today();
const perStaffDay = new Map();
const perStaffMinute = new Map(); // staffId → mốc thời gian các câu hỏi trong 60 giây gần nhất

/**
 * Chặn khi công tắc khẩn cấp bật, trợ lý admin bị tắt, nhân viên hỏi quá nhanh / quá nhiều trong ngày,
 * hoặc admin đã dùng hết token trong ngày. Ném ApiError; `reason` để ghi Security Audit Log.
 */
export async function checkAdminQuota(staffId) {
  const s = await getSettings();
  const block = (code, reason, message) => {
    bump({ adminBlocked: 1 });
    throw Object.assign(new ApiError(code, message), { reason });
  };
  if (await killSwitchActive()) block("AI_UNAVAILABLE", "kill_switch", KILLED);
  if (!s.adminEnabled) block("AI_UNAVAILABLE", "disabled", "Trợ lý AI admin đang tắt trong cấu hình chatbot.");
  const id = String(staffId);
  const now = Date.now();
  const recent = (perStaffMinute.get(id) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= ADMIN_PER_MINUTE) block("RATE_LIMITED", "per_minute");
  if (adminDay !== today()) {
    adminDay = today();
    perStaffDay.clear();
  }
  const n = (perStaffDay.get(id) ?? 0) + 1;
  if (s.adminDailyPerStaff > 0 && n > s.adminDailyPerStaff) block("CHAT_QUOTA", "per_day", "Bạn đã dùng hết lượt hỏi Trợ lý AI hôm nay.");
  if (s.adminDailyTokens > 0 && (await adminTokensToday()) >= s.adminDailyTokens) block("CHAT_QUOTA", "tokens", "Trợ lý AI đã dùng hết hạn mức token hôm nay.");
  recent.push(now);
  perStaffMinute.set(id, recent);
  perStaffDay.set(id, n);
  return s;
}

export const resetQuota = () => {
  perIp.clear();
  perStaffDay.clear();
  perStaffMinute.clear();
};

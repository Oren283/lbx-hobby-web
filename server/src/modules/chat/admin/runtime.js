// Thực thi Function Calling của Trợ lý admin theo Zero Trust (API.md §7.16, §8.14).
// TRƯỚC MỖI lần chạy công cụ: (1) allowlist tên, (2) xác minh lại JWT, (3) đọc lại nhân viên từ DB (còn hoạt động, vai trò
// không đổi), (4) RBAC theo vai trò vừa đọc, (5) zod .strict() cho tham số, (6) giới hạn số lần gọi. SAU khi chạy: che dữ liệu
// (DLP), vô hiệu chỉ dẫn chèn trong kết quả, giới hạn kích thước. Mọi lần bị chặn ghi Security Audit Log.
import { verifyAccessToken } from "../../../utils/tokens.js";
import { ApiError } from "../../../utils/ApiError.js";
import { Staff } from "../../staff/staff.model.js";
import { findTool, allowed, toolsForRole } from "./assistant.tools.js";
import { AssistantToolLog } from "./toolLog.model.js";
import { redactDeep } from "../security/dlp.js";
import { neutralizeInjection } from "../guard.js";
import { securityEvent } from "../security/security.service.js";

/** Số lần gọi công cụ tối đa cho một câu hỏi (chống vòng lặp / tốn tài nguyên). */
export const MAX_TOOL_CALLS = 6;
/** Thời gian tối đa của một công cụ. */
const TOOL_TIMEOUT = 8_000;
/** Kích thước tối đa (ký tự JSON) của kết quả gửi sang Gemini. */
const RESULT_MAX = 12_000;

const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`quá ${ms} ms`)), ms))]);

/** Tham số để lưu nhật ký: đã che, chuỗi ≤ 100 ký tự. */
const logArgs = (args) => {
  const { value } = redactDeep(args ?? {}, { maxDepth: 2, maxArray: 5, maxString: 100 });
  return value && typeof value === "object" ? value : {};
};

/** Cắt mảng dài nhất cho tới khi JSON vừa RESULT_MAX. */
function fit(value) {
  let v = value;
  for (let i = 0; i < 8 && JSON.stringify(v).length > RESULT_MAX; i++) {
    if (Array.isArray(v)) v = v.slice(0, Math.ceil(v.length / 2));
    else if (v && typeof v === "object") {
      const [k] = Object.entries(v).filter(([, x]) => Array.isArray(x)).sort((a, b) => JSON.stringify(b[1]).length - JSON.stringify(a[1]).length)[0] ?? [];
      if (!k) break;
      v = { ...v, [k]: v[k].slice(0, Math.ceil(v[k].length / 2)), truncated: true };
    } else break;
  }
  return v;
}

const count = (d) => (Array.isArray(d) ? d.length : ["items", "orders", "entries", "signals", "months"].map((k) => d?.[k]).find(Array.isArray)?.length);

/**
 * @param {{ staff: { _id: unknown, name: string, role: string }, token: string }} session
 */
export function createAdminRuntime({ staff, token }) {
  const actor = `staff:${staff._id}`;
  const base = { realm: "admin", actor, actorName: staff.name, role: staff.role };
  const logs = [];
  const results = []; // { name, data, view } để dựng khối giao diện
  let calls = 0;
  let dlpHits = new Set();

  const deny = async (name, reason, type, severity, args, detail) => {
    logs.push({ staffId: staff._id, role: staff.role, name: String(name).slice(0, 60), args: logArgs(args), ok: false, denied: reason, error: detail?.slice(0, 200), ms: 0 });
    await securityEvent({ ...base, type, severity, tool: String(name).slice(0, 60), detail });
  };

  /** Xác minh lại phiên NGAY TRƯỚC khi chạy công cụ; trả về vai trò hiện tại hoặc ném lỗi dừng cả câu trả lời. */
  async function reauthorize(name) {
    try {
      verifyAccessToken("staff", token);
    } catch {
      await deny(name, "revoked", "AUTH_REVOKED", "medium", {}, "Token hết hạn / không hợp lệ giữa chừng");
      throw Object.assign(new ApiError("TOKEN_EXPIRED"), { fatal: true });
    }
    const fresh = await Staff.findById(staff._id).select("active role").lean();
    if (!fresh?.active || fresh.role !== staff.role) {
      await deny(name, "revoked", "AUTH_REVOKED", "high", {}, !fresh?.active ? "Tài khoản bị khóa giữa chừng" : "Vai trò thay đổi giữa chừng");
      throw Object.assign(new ApiError(fresh?.active === false ? "ACCOUNT_DISABLED" : "UNAUTHENTICATED"), { fatal: true });
    }
    return fresh.role;
  }

  async function execute(name, rawArgs) {
    const started = Date.now();
    calls++;
    if (calls > MAX_TOOL_CALLS) {
      await deny(name, "limit", "TOOL_LIMIT", "medium", rawArgs, `Vượt ${MAX_TOOL_CALLS} lần gọi công cụ trong một câu hỏi`);
      return { error: "Đã đủ số lần tra cứu cho câu hỏi này; hãy trả lời với dữ liệu đã có." };
    }
    const tool = findTool(name);
    if (!tool) {
      await deny(name, "not_allowed", "TOOL_DENIED", "high", rawArgs, "Công cụ không có trong allowlist");
      return { error: "Không có công cụ này." };
    }
    const role = await reauthorize(name);
    if (!allowed(tool, role)) {
      await deny(name, "not_allowed", "TOOL_DENIED", "high", rawArgs, `Vai trò ${role} không có quyền`);
      return { error: "Vai trò này không được xem dữ liệu đó." };
    }
    const parsed = tool.schema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      const issue = parsed.error.issues.map((i) => `${i.path.join(".") || "args"}: ${i.message}`).join("; ").slice(0, 200);
      await deny(name, "invalid_args", "TOOL_INVALID_ARGS", "low", rawArgs, issue);
      return { error: `Tham số không hợp lệ: ${issue}` };
    }
    try {
      const out = await timeout(tool.run(parsed.data, { role }), TOOL_TIMEOUT);
      const dlp = redactDeep(out.data);
      dlp.hits.forEach((h) => dlpHits.add(h));
      const safe = neutralizeInjection(dlp.value);
      if (safe.found) await securityEvent({ ...base, type: "INDIRECT_INJECTION", severity: "medium", tool: name, detail: `${safe.found} chuỗi trong kết quả công cụ giống chỉ dẫn, đã ẩn` });
      const data = fit(safe.value);
      // View (tên khách cho thẻ đơn) không đi qua Gemini; vẫn che dữ liệu liên hệ phòng khi lọt
      const view = out.view ? redactDeep(out.view).value : undefined;
      if (!data?.error) results.push({ name, data, view, role });
      logs.push({ staffId: staff._id, role, name, args: logArgs(parsed.data), ok: !data?.error, ...(data?.error ? { error: String(data.error).slice(0, 200) } : {}), ms: Date.now() - started, count: count(data) });
      return data;
    } catch (err) {
      if (err.fatal) throw err;
      console.error(`Trợ lý: công cụ ${name}:`, err.message);
      logs.push({ staffId: staff._id, role, name, args: logArgs(parsed.data), ok: false, error: err.message.slice(0, 200), ms: Date.now() - started });
      return { error: "Không tra cứu được dữ liệu." };
    }
  }

  return {
    execute,
    results,
    logs,
    get dlpHits() {
      return [...dlpHits];
    },
    /** Khai báo cho Gemini: chỉ công cụ vai trò này được dùng; run() luôn đi qua execute(). */
    functions: toolsForRole(staff.role).map(({ name, description, parameters }) => ({ name, description, ...(parameters ? { parameters } : {}), run: (args) => execute(name, args) })),
    async save() {
      if (!logs.length) return;
      try {
        await AssistantToolLog.insertMany(logs, { ordered: false });
      } catch (err) {
        console.error("Trợ lý: không ghi được nhật ký công cụ:", err.message);
      }
    },
  };
}

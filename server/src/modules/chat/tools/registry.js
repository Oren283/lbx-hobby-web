// Tool Registry của LBX Bot (API.md §6.8): mọi công cụ khai báo một chỗ, kiểm tham số bằng zod,
// chạy qua cùng một hàm execute() (router hay model gọi đều vậy) và ghi nhật ký thực thi.
import { z } from "zod";
import { ChatToolLog } from "./toolLog.model.js";
import { mask, redactDeep, CLIENT_KEEP } from "../security/dlp.js";
import { neutralizeInjection } from "../guard.js";

/**
 * @typedef {object} ToolFn một hàm Gemini gọi được
 * @property {string} tool nhóm trong registry (ProductSearchTool…)
 * @property {string} name tên hàm Gemini
 * @property {string} description
 * @property {object} [parameters] schema kiểu Gemini (OBJECT)
 * @property {import("zod").ZodType} [schema] kiểm tham số; không có = không nhận tham số
 * @property {(args: object, ctx: object) => Promise<object>} run
 */

const NO_ARGS = z.object({}).passthrough();
const ERROR = "Không tra cứu được dữ liệu.";

/** Số dòng trong kết quả (để thống kê), nếu kết quả là danh sách. */
function countOf(result) {
  if (Array.isArray(result)) return result.length;
  for (const k of ["items", "donHang", "taiLieu"]) if (Array.isArray(result?.[k])) return result[k].length;
  return undefined;
}

/** Tham số để lưu nhật ký: chuỗi cắt 200 ký tự, mảng tối đa 10 phần tử. */
function safeArgs(v, depth = 0) {
  if (typeof v === "string") return mask(v.slice(0, 200)); // nhật ký không giữ dữ liệu cá nhân / bí mật
  if (Array.isArray(v)) return v.slice(0, 10).map((x) => safeArgs(x, depth + 1));
  if (v && typeof v === "object" && depth < 3) return Object.fromEntries(Object.entries(v).slice(0, 20).map(([k, x]) => [k, safeArgs(x, depth + 1)]));
  return v;
}

/**
 * Bộ công cụ của một lượt trả lời: `functions` (đưa cho Gemini), `execute` (router gọi), `logs`, `save()`.
 * @param {ToolFn[]} fns
 * @param {object} ctx dữ liệu của lượt (khách, sản phẩm đã tìm…), truyền vào run()
 */
export function createRuntime(fns, ctx, { onInjection } = {}) {
  const logs = [];
  const byName = new Map(fns.map((f) => [f.name, f]));

  async function execute(name, args, source = "model") {
    const fn = byName.get(name);
    const started = Date.now();
    const log = (entry) => logs.push({ tool: fn?.tool ?? "?", name, source, ms: Date.now() - started, ...entry });
    if (!fn) {
      log({ args: safeArgs(args ?? {}), ok: false, error: "Không có công cụ này." });
      return { error: "Không có công cụ này." };
    }
    const parsed = (fn.schema ?? NO_ARGS).safeParse(args ?? {});
    if (!parsed.success) {
      const error = `Tham số không hợp lệ: ${parsed.error.issues.map((i) => `${i.path.join(".") || "args"} ${i.message}`).join("; ").slice(0, 300)}`;
      log({ args: safeArgs(args ?? {}), ok: false, error });
      return { error };
    }
    try {
      // Kết quả công cụ đi vào prompt: che bí mật (giữ liên hệ công khai của shop) và vô hiệu chỉ dẫn chèn (đánh giá, tin tức…)
      const safe = neutralizeInjection(redactDeep(await fn.run(parsed.data, ctx), CLIENT_KEEP).value);
      if (safe.found) onInjection?.(name, safe.found);
      const result = safe.value;
      log({ args: safeArgs(parsed.data), ok: !result?.error, ...(result?.error ? { error: String(result.error).slice(0, 300) } : {}), count: countOf(result) });
      return result;
    } catch (err) {
      console.error(`Công cụ chat ${name}:`, err.message);
      log({ args: safeArgs(parsed.data), ok: false, error: err.message.slice(0, 300) });
      return { error: ERROR };
    }
  }

  return {
    execute,
    logs,
    /** Khai báo cho Gemini; run() đi qua execute() để được kiểm tham số + ghi nhật ký. */
    functions: fns.map(({ name, description, parameters }) => ({ name, description, ...(parameters ? { parameters } : {}), run: (args) => execute(name, args, "model") })),
    /** Ghi nhật ký của lượt này (một lần insert); lỗi chỉ ghi log, không làm hỏng câu trả lời. */
    async save(conversationId, intent) {
      if (!logs.length) return;
      try {
        await ChatToolLog.insertMany(logs.map((l) => ({ ...l, conversationId, intent })), { ordered: false });
      } catch (err) {
        console.error("Không ghi được nhật ký công cụ chat:", err.message);
      }
    },
  };
}

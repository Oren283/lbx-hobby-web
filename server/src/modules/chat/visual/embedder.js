// Embedding ảnh chạy local (API.md §6.8 bước 2). Một worker thread duy nhất, tải model lần đầu dùng (file lưu ở
// VISUAL_MODEL_DIR), các yêu cầu xếp hàng trong worker. Có timeout; lỗi / tắt (VISUAL_ENABLED=false) → available() = false,
// để pipeline dùng đường dự phòng. Kiểm thử thay bằng setEmbedder().
import { Worker } from "node:worker_threads";
import path from "node:path";
import { env } from "../../../config/env.js";

const LOAD_TIMEOUT = 180_000; // lần đầu phải tải ~100 MB
const RUN_TIMEOUT = 15_000;

let worker = null;
let loading = null;
let broken = null; // lý do lỗi tải model
let seq = 0;
const pending = new Map();
let override = null;

/** Kiểm thử: thay hàm embedding (views → vectors). null = dùng model thật. */
export function setEmbedder(fn) {
  override = fn;
}

export const modelId = () => (override ? "test" : env.VISUAL_MODEL);
export const enabled = () => Boolean(override) || (env.VISUAL_ENABLED && !env.isTest);

function start() {
  loading ??= new Promise((resolve, reject) => {
    const w = new Worker(new URL("./embed.worker.js", import.meta.url), { execArgv: [], workerData: { model: env.VISUAL_MODEL, cacheDir: path.resolve(env.VISUAL_MODEL_DIR) } });
    const timer = setTimeout(() => reject(new Error("tải model quá lâu")), LOAD_TIMEOUT);
    w.on("message", (m) => {
      if ("ready" in m) {
        clearTimeout(timer);
        if (m.ready) resolve(w);
        else reject(new Error(m.error));
        return;
      }
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      clearTimeout(p.timer);
      if (m.error) p.reject(new Error(m.error));
      else p.resolve(m.vectors);
    });
    w.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
      for (const p of pending.values()) p.reject(err);
      pending.clear();
      worker = null;
      loading = null;
    });
    w.unref(); // không giữ tiến trình sống (kiểm thử / tắt server)
  }).then(
    (w) => {
      worker = w;
      return w;
    },
    (err) => {
      broken = err.message;
      console.error("Tìm bằng ảnh: không tải được model ảnh:", err.message);
      loading = null;
      throw err;
    },
  );
  return loading;
}

/** Model đã sẵn sàng hoặc có thể tải (chưa lỗi). */
export const available = () => enabled() && (Boolean(override) || !broken);

/** Tải model sẵn (khởi động server), lỗi chỉ ghi log. */
export function warmUp() {
  if (!override && enabled()) start().catch(() => {});
}

/**
 * @param {{ data: Uint8Array, width: number, height: number }[]} views
 * @returns {Promise<number[][]>} vector đã chuẩn hóa, cùng thứ tự
 */
export async function embedViews(views) {
  if (override) return override(views);
  if (!enabled()) throw new Error("tìm bằng ảnh đang tắt");
  const w = worker ?? (await start());
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`embedding quá ${RUN_TIMEOUT} ms`));
    }, RUN_TIMEOUT * Math.max(1, views.length));
    pending.set(id, { resolve, reject, timer });
    w.postMessage({ id, views });
  });
}

/** Thử lại sau khi lỗi tải (vd. admin bấm đồng bộ ảnh). */
export function resetBroken() {
  broken = null;
}

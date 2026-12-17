// Đánh giá tìm sản phẩm bằng ảnh (API.md §6.8): npm run eval:visual -- [--verify] [--every 2] [--limit 40] [--variants goc,goc-khac]
// Ảnh lấy theo eval/visual/manifest.json; mỗi ảnh sinh các biến thể (góc khác, thiếu phụ kiện, ảnh mờ) và chạy
// "leave-one-out": bỏ các ảnh index gần như trùng ảnh truy vấn (cosine ≥ 0,97) để mô phỏng ảnh khách chưa từng thấy.
// Không có --verify: chỉ đo phần vector (không tốn token). Có --verify: gọi Gemini xác minh như khi chạy thật.
// In Top-1, Top-5 recall, tỷ lệ nhận sai, độ trễ, token, và bảng ngưỡng để hiệu chỉnh VISUAL_MATCH / VISUAL_SIMILAR.
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import sharp from "sharp";
import { env } from "../src/config/env.js";
import { visualSearch } from "../src/modules/chat/visual/visualSearch.service.js";
import { ensureIndexed } from "../src/modules/chat/visual/imageIndex.service.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const EVAL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "eval", "visual");
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? def : (process.argv[i + 1] ?? true);
};
const VERIFY = process.argv.includes("--verify");
const LIMIT = Number(arg("limit", 0)) || Infinity;
const EVERY = Math.max(1, Number(arg("every", 1)) || 1); // lấy mẫu đều: 1 ảnh mỗi EVERY ảnh (đỡ token khi --verify)
const VARIANTS = {
  goc: (img) => img,
  "goc-khac": (img) => img.flop().rotate(12, { background: "#ffffff" }),
  "thieu-phu-kien": async (img) => {
    const { width, height } = await img.metadata();
    return img.extract({ left: Math.round(width * 0.3), top: Math.round(height * 0.1), width: Math.round(width * 0.6), height: Math.round(height * 0.8) });
  },
  "anh-mo": async (img) => sharp(await img.resize(160, 160, { fit: "inside" }).jpeg({ quality: 35 }).toBuffer()),
};
const pick = String(arg("variants", VERIFY ? "goc,goc-khac" : Object.keys(VARIANTS).join(","))).split(",");

async function cases() {
  const { groups } = JSON.parse(await readFile(path.join(EVAL, "manifest.json"), "utf8"));
  const out = [];
  for (const g of groups) {
    const dir = path.resolve(ROOT, g.dir);
    const files = await readdir(dir).catch(() => []);
    for (const f of files.filter((x) => new RegExp(g.match, "i").test(x))) out.push({ file: path.join(dir, f), name: `${g.dir}/${f}`, sku: g.sku, tags: g.tags ?? [] });
  }
  return out.filter((_, i) => i % EVERY === 0).slice(0, LIMIT);
}

const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : "—");
const q = (arr, p) => (arr.length ? [...arr].sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor(p * arr.length))] : 0);

await mongoose.connect(env.MONGODB_URI);
await ensureIndexed();
const rows = [];
for (const c of await cases()) {
  for (const variant of pick) {
    let buf;
    try {
      buf = await (await VARIANTS[variant](sharp(c.file).rotate())).jpeg({ quality: 85 }).toBuffer();
    } catch (err) {
      console.error(`Bỏ ${c.name} (${variant}): ${err.message}`);
      continue;
    }
    const usage = { in: 0, out: 0 };
    const t = Date.now();
    try {
      const r = await visualSearch({ mimeType: "image/jpeg", data: buf.toString("base64") }, { usage, verifyWithGemini: VERIFY, excludeAbove: 0.97 });
      const final = r.status === "match" ? r.match.sku : null;
      rows.push({
        name: c.name, variant, tags: c.tags, expected: c.sku, status: r.status, confidence: r.confidence, chosen: r.chosen, final,
        top1: r.topSku, top5: r.candidates.map((x) => x.sku), ms: Date.now() - t, tokens: usage.in + usage.out,
      });
      process.stdout.write(final === c.sku || (!c.sku && !final) ? "." : r.status === "match" ? "X" : "?");
    } catch (err) {
      rows.push({ name: c.name, variant, tags: c.tags, expected: c.sku, error: err.message, ms: Date.now() - t, tokens: usage.in + usage.out });
      process.stdout.write("E");
    }
  }
}
console.log("\n");

const pos = rows.filter((r) => r.expected && !r.error);
const neg = rows.filter((r) => !r.expected && !r.error);
const report = (label, rs) => {
  const ps = rs.filter((r) => r.expected);
  const ns = rs.filter((r) => !r.expected);
  const wrong = rs.filter((r) => r.status === "match" && r.final !== r.expected).length;
  return {
    nhom: label, anh: rs.length,
    top1Vector: pct(ps.filter((r) => r.top1 === r.expected).length, ps.length),
    top5Recall: pct(ps.filter((r) => r.top5.includes(r.expected)).length, ps.length),
    ...(VERIFY ? { khopDung: pct(ps.filter((r) => r.final === r.expected).length, ps.length), tuongTu: pct(rs.filter((r) => r.status === "similar").length, rs.length) } : {}),
    nhanSai: pct(wrong, rs.length),
    amTinhDung: ns.length ? pct(ns.filter((r) => r.status !== "match").length, ns.length) : "—",
    p50ms: q(rs.map((r) => r.ms), 0.5), p95ms: q(rs.map((r) => r.ms), 0.95),
    tokenTB: rs.length ? Math.round(rs.reduce((s, r) => s + r.tokens, 0) / rs.length) : 0,
  };
};
const ok = rows.filter((r) => !r.error);
console.table([report("TẤT CẢ", ok), ...pick.map((v) => report(v, ok.filter((r) => r.variant === v))), ...[...new Set(ok.flatMap((r) => r.tags))].map((t) => report(`#${t}`, ok.filter((r) => r.tags.includes(t))))]);

// Bảng ngưỡng (hiệu chỉnh VISUAL_MATCH): với mỗi ngưỡng, bao nhiêu ảnh được "khớp" và trong đó đúng bao nhiêu
if (VERIFY) {
  const th = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9].map((t) => {
    const m = ok.filter((r) => r.chosen && r.confidence >= t);
    return { nguong: t, duocKhop: pct(m.length, ok.length), doChinhXac: pct(m.filter((r) => r.chosen === r.expected).length, m.length), sai: m.filter((r) => r.chosen !== r.expected).length };
  });
  console.log(`Ngưỡng hiện tại: VISUAL_MATCH=${env.VISUAL_MATCH}, VISUAL_SIMILAR=${env.VISUAL_SIMILAR}`);
  console.table(th);
}
const errors = rows.filter((r) => r.error);
if (errors.length) console.log(`${errors.length} lỗi:`, errors.slice(0, 5).map((r) => `${r.name}: ${r.error}`));
const misses = pos.filter((r) => (VERIFY ? r.status === "match" && r.final !== r.expected : r.top1 !== r.expected)).slice(0, 15);
if (misses.length) console.log(VERIFY ? "Nhận sai:" : "Top-1 sai:", misses.map((r) => `${r.name} [${r.variant}] → ${VERIFY ? r.final : r.top1} (đúng ${r.expected})`));

await mkdir(path.join(EVAL, "reports"), { recursive: true });
const file = path.join(EVAL, "reports", `${new Date().toISOString().replace(/[:.]/g, "-")}${VERIFY ? "-verify" : ""}.json`);
await writeFile(file, JSON.stringify({ at: new Date(), model: env.VISUAL_MODEL, verify: VERIFY, thresholds: { match: env.VISUAL_MATCH, similar: env.VISUAL_SIMILAR }, rows }, null, 1));
console.log(`Chi tiết: ${path.relative(ROOT, file)} (${neg.length} ảnh âm tính, ${pos.length} ảnh có SKU)`);
await mongoose.disconnect();
process.exit(0);

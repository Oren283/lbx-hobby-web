// RAG: chia nội dung công khai thành đoạn → embedding → lưu MongoDB → tìm theo cosine.
// Giá và tồn kho KHÔNG nằm trong vector (luôn đọc trực tiếp khi trả lời).
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { Knowledge } from "./knowledge.model.js";
import { KnowledgeDoc } from "./knowledgeDoc.model.js";
import { embed } from "./gemini.service.js";
import { Product } from "../products/product.model.js";
import { Post, visibleFilter } from "../posts/post.model.js";
import { Store } from "../stores/store.model.js";
import { env } from "../../config/env.js";

const DIR = new URL("../../../knowledge/", import.meta.url);
const CHUNK = 1500; // ký tự
const BATCH = 50;
const SYNC_EVERY = 60_000;

/** Gộp các đoạn văn thành khối ≤ CHUNK ký tự; đoạn quá dài thì cắt. */
export function chunk(paragraphs, size = CHUNK) {
  const out = [];
  let cur = "";
  for (const p of paragraphs.flatMap((x) => x.match(new RegExp(`[\\s\\S]{1,${size}}`, "g")) ?? [])) {
    if (cur && cur.length + p.length + 1 > size) {
      out.push(cur);
      cur = "";
    }
    cur = cur ? `${cur}\n${p}` : p;
  }
  if (cur) out.push(cur);
  return out;
}

async function documents() {
  const docs = [];
  const add = (key, title, paragraphs, sku) =>
    chunk(paragraphs.filter((p) => p?.trim())).forEach((body, i) => docs.push({ key: `${key}#${i}`, sku, text: `${title}\n${body}` }));

  for (const file of (await readdir(DIR)).filter((f) => f.endsWith(".md"))) {
    const sections = (await readFile(new URL(file, DIR), "utf8")).split(/^## /m).slice(1);
    sections.forEach((s) => {
      const [title, ...rest] = s.split(/\r?\n/);
      add(`file:${file}:${title}`, title, rest);
    });
  }
  for (const p of await Product.find({ status: "ACTIVE" }).select("sku name brand category description features specs isPreorder").lean()) {
    add(`product:${p.sku}`, `Sản phẩm: ${p.name}`, [`Hãng: ${p.brand}. Danh mục: ${p.category || "chưa xác định"}.${p.isPreorder ? " Hàng đặt trước." : ""}`, p.description, ...(p.features ?? []), ...(p.specs ?? []).map((s) => `${s.label}: ${s.value}`)], p.sku);
  }
  for (const d of await KnowledgeDoc.find({ enabled: true }).lean()) add(`custom:${d._id}`, d.title, d.body.split(/\r?\n+/));
  for (const p of await Post.find(visibleFilter()).lean()) add(`post:${p.slug}`, `Tin tức: ${p.title}`, [p.excerpt, ...p.body.map((t) => t.replace(/!\[[^\]]*\]\([^)]*\)/g, ""))]);
  for (const s of await Store.find({ status: "OPEN" }).lean()) {
    add(`store:${s._id}`, `Cửa hàng: ${s.name}`, [`Địa chỉ: ${s.address}, ${s.province}.${s.phone ? ` Điện thoại: ${s.phone}.` : ""}`]);
  }
  return docs;
}

/** Chỉ embed đoạn mới hoặc đã đổi; xóa đoạn không còn (sản phẩm ẩn, bài gỡ…). */
async function runSync() {
  const docs = await documents();
  const old = new Map((await Knowledge.find().select("key hash").lean()).map((k) => [k.key, k.hash]));
  for (const d of docs) d.hash = createHash("sha256").update(`${env.GEMINI_EMBED_MODEL}\n${d.sku ?? ""}\n${d.text}`).digest("hex");
  const changed = docs.filter((d) => old.get(d.key) !== d.hash);

  const keys = new Set(docs.map((d) => d.key));
  const stale = [...old.keys()].filter((k) => !keys.has(k));
  if (stale.length) await Knowledge.deleteMany({ key: { $in: stale } });

  for (let i = 0; i < changed.length; i += BATCH) {
    const part = changed.slice(i, i + BATCH);
    const vectors = await embed(part.map((d) => d.text), "RETRIEVAL_DOCUMENT");
    await Knowledge.bulkWrite(part.map((d, j) => ({ updateOne: { filter: { key: d.key }, update: { $set: { ...d, vector: vectors[j] } }, upsert: true } })));
  }
  return { total: docs.length, embedded: changed.length, removed: stale.length };
}

// Các lần đồng bộ xếp hàng, không chạy song song (tránh hai bên cùng embed một đoạn)
let queue = Promise.resolve();
export function sync() {
  const run = queue.then(runSync, runSync);
  queue = run.catch(() => {});
  return run;
}

let syncedAt = 0;
let running = null;
function syncIfDue() {
  if (!running && Date.now() - syncedAt > SYNC_EVERY) {
    running = sync()
      .catch((err) => console.error("RAG: không cập nhật được kho kiến thức:", err.message))
      .finally(() => {
        syncedAt = Date.now();
        running = null;
      });
  }
  return running;
}

export function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

// --- Tìm kiếm vector ---------------------------------------------------------
const INDEX = "knowledge_vector";
const DIMS = 768; // khớp outputDimensionality trong gemini.service.js
const atlas = () => env.RAG_SEARCH === "atlas" || (env.RAG_SEARCH === "auto" && env.MONGODB_URI.startsWith("mongodb+srv://"));
let atlasBroken = false;
let indexReady;

/** Tạo index $vectorSearch một lần (Atlas). Lỗi → dùng cosine trong Node. */
async function ensureIndex() {
  indexReady ??= (async () => {
    const col = Knowledge.collection;
    const have = await col.listSearchIndexes(INDEX).toArray();
    if (!have.length) {
      await col.createSearchIndex({ name: INDEX, type: "vectorSearch", definition: { fields: [{ type: "vector", path: "vector", numDimensions: DIMS, similarity: "cosine" }] } });
    }
  })().catch((err) => {
    atlasBroken = true;
    console.error("RAG: không tạo được Atlas vector index, dùng cosine trong Node:", err.message);
  });
  return indexReady;
}

async function searchAtlas(q, k) {
  await ensureIndex();
  if (atlasBroken) return null;
  const rows = await Knowledge.aggregate([
    { $vectorSearch: { index: INDEX, path: "vector", queryVector: q, numCandidates: Math.max(50, k * 20), limit: k } },
    { $project: { sku: 1, text: 1, score: { $meta: "vectorSearchScore" } } },
  ]);
  // Atlas chuẩn hóa cosine về [0, 1]: (1 + cos) / 2
  return rows.map((d) => ({ sku: d.sku, text: d.text, score: 2 * d.score - 1 }));
}

async function searchMemory(q, k) {
  const all = await Knowledge.find().select("sku text vector").lean();
  return all
    .map((d) => ({ sku: d.sku, text: d.text, score: cosine(q, d.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

// --- Cache embedding của câu hỏi (câu lặp lại không tốn lượt gọi Gemini) -------
const CACHE_TTL = 60 * 60_000;
const CACHE_MAX = 500;
const queryCache = new Map();

export const clearQueryCache = () => queryCache.clear();

async function queryVector(question) {
  const key = createHash("sha256").update(`${env.GEMINI_EMBED_MODEL}
${question.toLowerCase().replace(/\s+/g, " ").trim()}`).digest("hex");
  const hit = queryCache.get(key);
  if (hit && hit.exp > Date.now()) {
    queryCache.delete(key); // đưa lên cuối để thành "mới dùng gần nhất"
    queryCache.set(key, hit);
    return hit.vector;
  }
  const [vector] = await embed([question.slice(0, 2000)], "RETRIEVAL_QUERY");
  queryCache.set(key, { vector, exp: Date.now() + CACHE_TTL });
  if (queryCache.size > CACHE_MAX) queryCache.delete(queryCache.keys().next().value);
  return vector;
}

/**
 * Các đoạn gần câu hỏi nhất có cosine ≥ RAG_MIN_SCORE (đoạn yếu không đưa vào prompt cho đỡ tốn token).
 * Lỗi (hết hạn mức…) → [] để bot vẫn trả lời bằng công cụ.
 */
export async function retrieve(question, k = env.RAG_TOP_K, minScore = env.RAG_MIN_SCORE) {
  try {
    await syncIfDue();
    const q = await queryVector(question);
    let hits = null;
    if (atlas() && !atlasBroken) {
      try {
        hits = await searchAtlas(q, k);
      } catch (err) {
        console.error("RAG: $vectorSearch lỗi, dùng cosine trong Node:", err.message);
      }
    }
    hits ??= await searchMemory(q, k);
    return hits.filter((h) => h.score >= minScore);
  } catch (err) {
    console.error("RAG: không tra cứu được:", err.message);
    return [];
  }
}

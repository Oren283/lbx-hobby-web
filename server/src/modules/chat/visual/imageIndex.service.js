// Kho vector ảnh sản phẩm (API.md §2.25, §6.8 bước 3): index MỌI ảnh của mọi sản phẩm ACTIVE, cập nhật nền khi admin
// thêm / sửa / xóa sản phẩm hay ảnh, tìm bằng Atlas $vectorSearch (dự phòng cosine trong Node). Chỉ tải ảnh Cloudinary của
// shop hoặc ảnh tải lên local của chính server, không tải URL tùy ý.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageVector } from "./imageVector.model.js";
import { Product } from "../../products/product.model.js";
import { preprocess } from "./preprocess.js";
import { embedViews, enabled, modelId } from "./embedder.js";
import { env } from "../../../config/env.js";
import { uploadRoot } from "../../../config/storage.js";

const INDEX = "product_image_vector";
/** Vector đã chuẩn hóa L2 → cosine = tích vô hướng. */
const dot = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};
const MAX_IMAGES = 12; // ảnh / sản phẩm được index
const FETCH_TIMEOUT = 8_000;

const hashOf = (url) => createHash("sha256").update(`${modelId()}\n${url}`).digest("hex");

/** Ảnh sản phẩm → Buffer, chỉ từ nguồn tin cậy (Cloudinary của shop, thư mục upload local). null = bỏ qua. */
export async function loadProductImage(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol === "https:" && u.hostname === "res.cloudinary.com") {
    const m = /^\/([^/]+)\/image\/upload\/(.+)$/.exec(u.pathname);
    if (!m || (env.CLOUDINARY_CLOUD_NAME && m[1] !== env.CLOUDINARY_CLOUD_NAME)) return null;
    const res = await fetch(`https://res.cloudinary.com/${m[1]}/image/upload/w_512,h_512,c_limit,f_jpg,q_80/${m[2]}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT) });
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) return null;
    return Buffer.from(await res.arrayBuffer());
  }
  if (url.startsWith(`${env.publicUrl}/uploads/`)) {
    const file = path.resolve(uploadRoot, decodeURIComponent(u.pathname.replace(/^\/uploads\//, "")));
    if (!file.startsWith(uploadRoot + path.sep)) return null; // chặn ../
    return readFile(file).catch(() => null);
  }
  return null;
}

/* ───────────── Index ───────────── */

/** Đồng bộ ảnh của các SKU (không truyền = toàn bộ). Sản phẩm không còn ACTIVE / ảnh bị gỡ → xóa vector. */
async function syncSkus(skus) {
  const filter = skus ? { sku: { $in: skus } } : {};
  const products = await Product.find({ ...filter, status: "ACTIVE" }).select("sku images").lean();
  const want = new Map(); // `${sku}|${url}` → { sku, url, idx }
  for (const p of products) (p.images ?? []).slice(0, MAX_IMAGES).forEach((url, idx) => want.set(`${p.sku}|${url}`, { sku: p.sku, url, idx }));
  const have = await ImageVector.find(filter).select("sku url hash idx").lean();
  const stale = have.filter((h) => !want.has(`${h.sku}|${h.url}`)).map((h) => h._id);
  if (stale.length) await ImageVector.deleteMany({ _id: { $in: stale } });
  const byKey = new Map(have.map((h) => [`${h.sku}|${h.url}`, h]));
  let embedded = 0;
  let failed = 0;
  const todo = [...want.values()].filter((w) => byKey.get(`${w.sku}|${w.url}`)?.hash !== hashOf(w.url));
  if (todo.length) await embedViews([]); // tải model trước: lỗi tải thì dừng cả lần đồng bộ, không thử từng ảnh
  for (const w of want.values()) {
    const old = byKey.get(`${w.sku}|${w.url}`);
    const hash = hashOf(w.url);
    if (old?.hash === hash) {
      if (old.idx !== w.idx) await ImageVector.updateOne({ _id: old._id }, { $set: { idx: w.idx } });
      continue;
    }
    try {
      const buf = await loadProductImage(w.url);
      if (!buf) {
        failed++;
        continue;
      }
      const { views } = await preprocess(buf);
      const [vector] = await embedViews(views);
      await ImageVector.updateOne({ sku: w.sku, url: w.url }, { $set: { idx: w.idx, model: modelId(), hash, vector } }, { upsert: true });
      embedded++;
    } catch (err) {
      failed++;
      console.error(`Tìm bằng ảnh: không index được ảnh ${w.sku}:`, err.message);
    }
  }
  return { products: products.length, images: want.size, embedded, removed: stale.length, failed };
}

// Các lần đồng bộ xếp hàng, không chạy song song
let queue = Promise.resolve();
const enqueue = (fn) => {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
};

/** Đồng bộ toàn bộ (admin bấm, hoặc lần tìm đầu tiên sau khi khởi động). */
export const syncAll = () => enqueue(() => syncSkus());

let dirty = new Set();
let timer = null;
/** Admin đổi sản phẩm → index lại các SKU đó trong nền (gom 2 giây). Lỗi chỉ ghi log. */
export function reindexLater(skus) {
  if (!enabled() || env.isTest) return;
  for (const s of skus ?? []) if (s) dirty.add(String(s).toUpperCase());
  if (timer || !dirty.size) return;
  timer = setTimeout(() => {
    timer = null;
    const batch = [...dirty];
    dirty = new Set();
    enqueue(() => syncSkus(batch)).catch((err) => console.error("Tìm bằng ảnh: index lại lỗi:", err.message));
  }, 2_000);
  timer.unref?.();
}

let initial = null;
/** Lần đầu cần tìm: bảo đảm đã đồng bộ ít nhất một lần từ khi khởi động (chạy nền, không chờ nếu đã có dữ liệu). */
export async function ensureIndexed() {
  if (!initial) initial = syncAll().catch((err) => console.error("Tìm bằng ảnh: đồng bộ ảnh lỗi:", err.message));
  if (!(await ImageVector.exists({ model: modelId() }))) await initial;
}

/* ───────────── Tìm ───────────── */

const atlas = () => env.RAG_SEARCH === "atlas" || (env.RAG_SEARCH === "auto" && env.MONGODB_URI.startsWith("mongodb+srv://"));
let atlasBroken = false;
let indexReady = null;

async function ensureAtlasIndex(dims) {
  indexReady ??= (async () => {
    const col = ImageVector.collection;
    const have = await col.listSearchIndexes(INDEX).toArray();
    if (!have.length) await col.createSearchIndex({ name: INDEX, type: "vectorSearch", definition: { fields: [{ type: "vector", path: "vector", numDimensions: dims, similarity: "cosine" }, { type: "filter", path: "model" }] } });
  })().catch((err) => {
    atlasBroken = true;
    console.error("Tìm bằng ảnh: không tạo được Atlas vector index, dùng cosine trong Node:", err.message);
  });
  return indexReady;
}

async function searchAtlas(q, k) {
  await ensureAtlasIndex(q.length);
  if (atlasBroken) return null;
  const rows = await ImageVector.aggregate([
    { $vectorSearch: { index: INDEX, path: "vector", queryVector: q, numCandidates: Math.max(100, k * 10), limit: k, filter: { model: modelId() } } },
    { $project: { sku: 1, url: 1, idx: 1, score: { $meta: "vectorSearchScore" } } },
  ]);
  return rows.map((d) => ({ sku: d.sku, url: d.url, idx: d.idx, score: 2 * d.score - 1 })); // Atlas: (1 + cos) / 2
}

async function searchMemory(q, k) {
  const all = await ImageVector.find({ model: modelId() }).select("sku url idx vector").lean();
  return all.map((d) => ({ sku: d.sku, url: d.url, idx: d.idx, score: dot(q, d.vector) })).sort((a, b) => b.score - a.score).slice(0, k);
}

/** k ảnh gần nhất với vector truy vấn: [{ sku, url, idx, score (cosine) }]. Atlas mới tạo index chưa kịp dựng → cosine. */
export async function searchImages(q, k = 40) {
  if (atlas() && !atlasBroken) {
    try {
      const hits = await searchAtlas(q, k);
      if (hits?.length) return hits;
    } catch (err) {
      console.error("Tìm bằng ảnh: $vectorSearch lỗi, dùng cosine trong Node:", err.message);
    }
  }
  return searchMemory(q, k);
}

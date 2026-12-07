import { ChatSettings } from "./settings.model.js";
import { env } from "../../config/env.js";

const FIELDS = ["enabled", "dailyPerIp", "dailyTokens", "minScore", "topK", "maxOutputTokens"];
const TTL = 15_000;
let cached;
let at = 0;

const defaults = () => ({ enabled: true, dailyPerIp: 100, dailyTokens: 1_000_000, minScore: env.RAG_MIN_SCORE, topK: env.RAG_TOP_K, maxOutputTokens: 2048 });
const pick = (doc) => ({ ...defaults(), ...Object.fromEntries(FIELDS.filter((f) => doc?.[f] !== undefined).map((f) => [f, doc[f]])) });

/** Cấu hình hiện hành (cache 15 giây). DB lỗi → dùng mặc định / bản cache cũ để bot không chết theo. */
export async function getSettings() {
  if (cached && Date.now() - at < TTL) return cached;
  try {
    cached = pick(await ChatSettings.findOne({ key: "main" }).lean());
  } catch (err) {
    console.error("Chat: không đọc được cấu hình:", err.message);
    cached ??= defaults();
  }
  at = Date.now();
  return cached;
}

export async function updateSettings(patch) {
  const doc = await ChatSettings.findOneAndUpdate({ key: "main" }, { $set: patch, $setOnInsert: { key: "main" } }, { upsert: true, returnDocument: "after", runValidators: true }).lean();
  cached = pick(doc);
  at = Date.now();
  return cached;
}

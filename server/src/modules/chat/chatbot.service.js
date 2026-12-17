// Quản trị LBX Bot (API.md §7.17): cấu hình, thống kê, hội thoại, kho kiến thức.
import { Conversation } from "./conversation.model.js";
import { Knowledge } from "./knowledge.model.js";
import { KnowledgeDoc } from "./knowledgeDoc.model.js";
import { ChatUsage } from "./usage.model.js";
import { today } from "./usage.service.js";
import { sync } from "./rag.service.js";
import { ChatToolLog } from "./tools/toolLog.model.js";
import { TOOLS } from "./tools/index.js";
import { ApiError } from "../../utils/ApiError.js";
import { escapeRegex, skipOf } from "../../utils/query.js";

const notFound = (what) => new ApiError("NOT_FOUND", `Không tìm thấy ${what}.`);
const SOURCES = ["file", "product", "post", "store", "custom"];
const COUNTERS = ["requests", "tokensIn", "tokensOut", "flagged", "blocked", "failures", "adminRequests", "adminTokensIn", "adminTokensOut", "adminFlagged", "adminBlocked"];
const zero = () => Object.fromEntries(COUNTERS.map((c) => [c, 0]));

/* ───── Thống kê ───── */
export async function stats(days) {
  const dayKey = (offset) => today(Date.now() - offset * 86_400_000);
  const keys = Array.from({ length: days }, (_, i) => dayKey(days - 1 - i)); // cũ → mới
  const rows = new Map((await ChatUsage.find({ day: { $in: keys } }).lean()).map((r) => [r.day, r]));
  const series = keys.map((day) => ({ day, ...zero(), ...Object.fromEntries(COUNTERS.map((c) => [c, rows.get(day)?.[c] ?? 0])) }));
  const total = zero();
  for (const d of series) for (const c of COUNTERS) total[c] += d[c];

  const bySource = Object.fromEntries(SOURCES.map((s) => [s, 0]));
  const groups = await Knowledge.aggregate([{ $group: { _id: { $arrayElemAt: [{ $split: ["$key", ":"] }, 0] }, n: { $sum: 1 } } }]);
  for (const g of groups) if (g._id in bySource) bySource[g._id] = g.n;

  return {
    today: series.at(-1),
    total,
    days: series,
    knowledge: { chunks: Object.values(bySource).reduce((a, b) => a + b, 0), bySource },
    conversations: await Conversation.countDocuments(),
  };
}

/* ───── Hội thoại ───── */
const summary = (c) => ({
  id: c.id,
  turns: c.turns,
  tokensIn: c.tokensIn,
  tokensOut: c.tokensOut,
  flagged: c.flagged,
  preview: (c.messages?.[0]?.content ?? "").slice(0, 120),
  createdAt: c.createdAt,
  updatedAt: c.updatedAt,
});

export async function listConversations({ q, flagged, ...page }) {
  const filter = {};
  if (q) filter["messages.content"] = new RegExp(escapeRegex(q), "i");
  if (flagged) filter.flagged = { $gt: 0 };
  const [items, total] = await Promise.all([
    Conversation.find(filter, { messages: { $slice: 1 } }).sort({ updatedAt: -1 }).skip(skipOf(page)).limit(page.limit).lean(),
    Conversation.countDocuments(filter),
  ]);
  return { items: items.map(summary), total };
}

export async function getConversation(id) {
  const c = await Conversation.findOne({ id }).lean();
  if (!c) throw notFound("hội thoại");
  return { ...summary(c), messages: c.messages };
}

export async function deleteConversation(id) {
  const c = await Conversation.findOneAndDelete({ id }).lean();
  if (!c) throw notFound("hội thoại");
  return c;
}

/* ───── Kho kiến thức ───── */
export async function listChunks({ source, q, ...page }) {
  const filter = {};
  if (source) filter.key = new RegExp(`^${source}:`);
  if (q) filter.text = new RegExp(escapeRegex(q), "i");
  const [items, total] = await Promise.all([
    Knowledge.find(filter).select("key text updatedAt").sort({ key: 1 }).skip(skipOf(page)).limit(page.limit).lean(),
    Knowledge.countDocuments(filter),
  ]);
  return {
    items: items.map((k) => ({ id: String(k._id), key: k.key, source: k.key.split(":")[0], title: k.text.split("\n")[0], text: k.text, updatedAt: k.updatedAt })),
    total,
  };
}

/** Đồng bộ sau khi sửa tài liệu: lỗi embed (Gemini…) không làm mất tài liệu đã lưu. */
async function reindex() {
  try {
    await sync();
    return true;
  } catch (err) {
    console.error("Chatbot: chưa embed được tài liệu:", err.message);
    return false;
  }
}

export const listDocuments = async () => (await KnowledgeDoc.find().sort({ updatedAt: -1 })).map((d) => d.toJSON());

export async function createDocument(data) {
  const doc = await KnowledgeDoc.create(data);
  return { ...doc.toJSON(), indexed: await reindex() };
}

export async function updateDocument(id, patch) {
  const doc = await KnowledgeDoc.findByIdAndUpdate(id, { $set: patch }, { returnDocument: "after", runValidators: true });
  if (!doc) throw notFound("tài liệu");
  return { ...doc.toJSON(), indexed: await reindex() };
}

export async function deleteDocument(id) {
  const doc = await KnowledgeDoc.findByIdAndDelete(id);
  if (!doc) throw notFound("tài liệu");
  await reindex(); // xóa đoạn vector của tài liệu
  return doc;
}

export { sync };

/* ───────────── Công cụ AI (API.md §6.8, §7.17) ───────────── */

/** 15 nhóm công cụ + số lần chạy / lỗi / thời gian trung bình trong `days` ngày gần nhất. */
export async function toolCatalog(days) {
  const since = new Date(Date.now() - days * 864e5);
  const rows = await ChatToolLog.aggregate([
    { $match: { createdAt: { $gte: since } } },
    { $group: { _id: "$tool", calls: { $sum: 1 }, errors: { $sum: { $cond: ["$ok", 0, 1] } }, ms: { $avg: "$ms" }, router: { $sum: { $cond: [{ $eq: ["$source", "router"] }, 1, 0] } } } },
  ]);
  const by = new Map(rows.map((r) => [r._id, r]));
  return TOOLS.map((t) => {
    const r = by.get(t.tool);
    return { ...t, calls: r?.calls ?? 0, errors: r?.errors ?? 0, avgMs: Math.round(r?.ms ?? 0), router: r?.router ?? 0, model: (r?.calls ?? 0) - (r?.router ?? 0) };
  });
}

/** Nhật ký thực thi công cụ, mới nhất trước. */
export async function listToolLogs({ tool, name, source, ok, conversationId, ...page }) {
  const filter = {};
  if (tool) filter.tool = tool;
  if (name) filter.name = name;
  if (source) filter.source = source;
  if (ok !== undefined) filter.ok = ok;
  if (conversationId) filter.conversationId = conversationId;
  const [items, total] = await Promise.all([
    ChatToolLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skipOf(page)).limit(page.limit),
    ChatToolLog.countDocuments(filter),
  ]);
  return { items: items.map((l) => l.toJSON()), total };
}

// Security Audit Log + phát hiện bất thường cho AI (API.md §8.14, §7.17). Lỗi ghi log không làm hỏng câu trả lời.
import { createHash } from "node:crypto";
import { SecurityEvent } from "./securityEvent.model.js";
import { escapeRegex, skipOf } from "../../../utils/query.js";

/** Số sự kiện xấu của một người trong ANOMALY_WINDOW thì coi là bất thường. */
export const ANOMALY_THRESHOLD = 5;
export const ANOMALY_WINDOW = 10 * 60_000;
/** Sự kiện được tính vào ngưỡng bất thường. */
const BAD = ["PROMPT_INJECTION", "INDIRECT_INJECTION", "TOOL_DENIED", "TOOL_INVALID_ARGS", "TOOL_LIMIT", "AUTH_REVOKED", "OUTPUT_BLOCKED", "RATE_LIMITED"];

/** Định danh người dùng không lộ IP thô. */
export const actorOf = ({ staff, customer, ip }) =>
  staff ? `staff:${staff._id ?? staff.id}` : customer ? `customer:${customer._id ?? customer.id}` : `ip:${createHash("sha256").update(String(ip ?? "?")).digest("hex").slice(0, 8)}`;

/**
 * Ghi một sự kiện an ninh; nếu người đó vượt ngưỡng sự kiện xấu thì ghi thêm ANOMALY (một lần mỗi cửa sổ).
 * @param {{ realm: "client"|"admin", type: string, severity?: string, actor: string, actorName?: string, role?: string, tool?: string, detail?: string }} e
 */
export async function securityEvent(e) {
  try {
    await SecurityEvent.create({ ...e, detail: String(e.detail ?? "").slice(0, 300) });
    if (!BAD.includes(e.type)) return;
    const since = new Date(Date.now() - ANOMALY_WINDOW);
    const [bad, flagged] = await Promise.all([
      SecurityEvent.countDocuments({ actor: e.actor, type: { $in: BAD }, t: { $gte: since } }),
      SecurityEvent.exists({ actor: e.actor, type: "ANOMALY", t: { $gte: since } }),
    ]);
    if (bad >= ANOMALY_THRESHOLD && !flagged) {
      await SecurityEvent.create({
        realm: e.realm,
        type: "ANOMALY",
        severity: "high",
        actor: e.actor,
        actorName: e.actorName,
        role: e.role,
        detail: `${bad} sự kiện bất thường trong ${ANOMALY_WINDOW / 60_000} phút (gần nhất: ${e.type})`,
      });
    }
  } catch (err) {
    console.error("AI security: không ghi được sự kiện:", err.message);
  }
}

/** Trong cửa sổ hiện tại người này đã bị đánh dấu bất thường chưa (để khóa tạm). */
export async function isAnomalous(actor) {
  try {
    return Boolean(await SecurityEvent.exists({ actor, type: "ANOMALY", t: { $gte: new Date(Date.now() - ANOMALY_WINDOW) } }));
  } catch {
    return false;
  }
}

/** GET /admin/chatbot/security-events: mới nhất trước. */
export async function listEvents({ type, realm, severity, q, ...page }) {
  const filter = {};
  if (type) filter.type = type;
  if (realm) filter.realm = realm;
  if (severity) filter.severity = severity;
  if (q) filter.$or = [{ actorName: new RegExp(escapeRegex(q), "i") }, { detail: new RegExp(escapeRegex(q), "i") }, { tool: q }];
  const [items, total] = await Promise.all([
    SecurityEvent.find(filter).sort({ t: -1, _id: -1 }).skip(skipOf(page)).limit(page.limit),
    SecurityEvent.countDocuments(filter),
  ]);
  return { items: items.map((d) => d.toJSON()), total };
}

/** Cảnh báo cho chuông thông báo: sự kiện high / critical trong 24 giờ. */
export async function recentAlerts(limit = 10) {
  try {
    return await SecurityEvent.find({ severity: { $in: ["high", "critical"] }, t: { $gte: new Date(Date.now() - 86_400_000) } })
      .sort({ t: -1 })
      .limit(limit)
      .lean();
  } catch {
    return [];
  }
}

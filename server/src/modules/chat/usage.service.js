import { ChatUsage } from "./usage.model.js";

/** Ngày theo giờ Việt Nam (UTC+7), dạng YYYY-MM-DD. */
export const today = (now = Date.now()) => new Date(now + 7 * 3600_000).toISOString().slice(0, 10);

/** Cộng dồn số liệu của hôm nay. Không bao giờ ném lỗi. */
export async function bump(inc) {
  try {
    await ChatUsage.updateOne({ day: today() }, { $inc: inc }, { upsert: true });
  } catch (err) {
    console.error("Chat: không ghi được thống kê:", err.message);
  }
}

export async function tokensToday() {
  const d = await ChatUsage.findOne({ day: today() }).select("tokensIn tokensOut").lean();
  return (d?.tokensIn ?? 0) + (d?.tokensOut ?? 0);
}

export async function adminTokensToday() {
  const d = await ChatUsage.findOne({ day: today() }).select("adminTokensIn adminTokensOut").lean();
  return (d?.adminTokensIn ?? 0) + (d?.adminTokensOut ?? 0);
}

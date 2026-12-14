import { Promo } from "./promo.model.js";
import { valueError } from "./promo.validation.js";
import { ApiError } from "../../utils/ApiError.js";
import { endOfDayVN, vnd } from "../../utils/format.js";
import { opts } from "../../utils/transaction.js";
import { csv, escapeRegex } from "../../utils/query.js";

const notFound = () => new ApiError("NOT_FOUND", "Không tìm thấy mã giảm giá.");

/* ───────────── Admin (§7.13) ───────────── */

/** Trạng thái thực tế: ACTIVE nhưng đã quá hạn → EXPIRED (không cần cron). */
const effectiveStatus = (p) => (p.status === "ACTIVE" && Date.now() > endOfDayVN(p.expiresAt).getTime() ? "EXPIRED" : p.status);
export const toAdmin = (p) => ({ ...p.toJSON(), expiresAt: p.expiresAt.toISOString().slice(0, 10), effectiveStatus: effectiveStatus(p) });

export async function list(query) {
  const filter = {};
  if (query.q) filter.code = new RegExp(escapeRegex(query.q), "i");
  const items = (await Promo.find(filter).sort({ createdAt: -1 })).map(toAdmin);
  const statuses = csv(query.status);
  return statuses.length ? items.filter((p) => statuses.includes(p.effectiveStatus)) : items;
}

function assertValue(type, value) {
  const msg = valueError(type, value);
  if (msg) throw new ApiError("VALIDATION_ERROR", undefined, { fields: { value: msg } });
}

export async function create(input) {
  assertValue(input.type, input.value);
  if (await Promo.exists({ code: input.code })) throw new ApiError("CONFLICT", "Mã giảm giá đã tồn tại.", { fields: { code: "Đã tồn tại." } });
  return Promo.create({ ...input, expiresAt: new Date(input.expiresAt) });
}

export async function update(code, patch) {
  const p = await Promo.findOne({ code });
  if (!p) throw notFound();
  assertValue(patch.type ?? p.type, patch.value ?? p.value);
  p.set({ ...patch, ...(patch.expiresAt ? { expiresAt: new Date(patch.expiresAt) } : {}) });
  await p.save();
  return p;
}

/** API.md §8.7: đã có lượt dùng → PAUSED (giữ lịch sử đơn), chưa dùng → xóa. */
export async function remove(code) {
  const p = await Promo.findOne({ code });
  if (!p) throw notFound();
  if (p.used > 0) {
    p.status = "PAUSED";
    await p.save();
    return { promo: p, result: "paused" };
  }
  await p.deleteOne();
  return { promo: p, result: "deleted" };
}

/* ───────────── Storefront (§6.5) ───────────── */

/** Mã khách chọn được lúc này: đang hoạt động, còn hạn, còn lượt, được phép hiện. Không lộ số lượt. */
export async function listPublic() {
  const items = await Promo.find({ status: "ACTIVE", showOnSite: { $ne: false } }).sort({ expiresAt: 1, code: 1 });
  return items
    .filter((p) => effectiveStatus(p) === "ACTIVE" && (p.limit === 0 || p.used < p.limit))
    .map((p) => ({ code: p.code, type: p.type, value: p.value, minOrder: p.minOrder, limited: p.limit > 0, expiresAt: p.expiresAt.toISOString().slice(0, 10) }));
}

/* ───────────── Checkout ───────────── */

/**
 * Kiểm tra mã giảm giá, đúng thứ tự trong API.md §8.5 (giống checkPromo() ở client/lib/data.ts).
 * @returns {{ promo, discount: number, freeShip: boolean }}
 */
export async function evaluatePromo(rawCode, subtotal, session) {
  const code = String(rawCode).trim().toUpperCase();
  const promo = await Promo.findOne({ code }, null, opts(session));
  if (!promo) throw new ApiError("PROMO_NOT_FOUND");
  if (promo.status !== "ACTIVE" || Date.now() > endOfDayVN(promo.expiresAt).getTime()) throw new ApiError("PROMO_EXPIRED");
  if (promo.limit > 0 && promo.used >= promo.limit) throw new ApiError("PROMO_EXHAUSTED");
  if (subtotal < promo.minOrder) throw new ApiError("PROMO_MIN_ORDER", `Đơn hàng tối thiểu ${vnd(promo.minOrder)}₫ để dùng mã này.`);

  const discount =
    promo.type === "PERCENT" ? Math.round((subtotal * promo.value) / 100) : promo.type === "AMOUNT" ? Math.min(promo.value, subtotal) : 0;
  return { promo, discount, freeShip: promo.type === "FREESHIP" };
}

/** Tăng used nguyên tử, chỉ khi còn lượt (API.md §8.5). */
export async function consumePromo(code, session) {
  const updated = await Promo.findOneAndUpdate(
    { code, $or: [{ limit: 0 }, { $expr: { $lt: ["$used", "$limit"] } }] },
    { $inc: { used: 1 } },
    opts(session, { returnDocument: "after" }),
  );
  if (!updated) throw new ApiError("PROMO_EXHAUSTED");
  return updated;
}

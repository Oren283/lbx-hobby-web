// Tồn kho theo chi nhánh (API.md §7.20, §8.21). Chi nhánh = cửa hàng (stores).
// product.stock là tổng cả shop, luôn bằng Σ branch_stocks.qty → hàng đang giữ / có thể bán (§8.3) không đổi.
import { BranchStock } from "./branchStock.model.js";
import { StockTransfer } from "./stockTransfer.model.js";
import { Store } from "../stores/store.model.js";
import { Product } from "../products/product.model.js";
import { StockMove } from "../inventory/stockMove.model.js";
import { heldBySku } from "../inventory/inventory.service.js";
import { slipCode } from "../counters/counter.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { withTransaction, opts } from "../../utils/transaction.js";
import { skipOf, escapeRegex } from "../../utils/query.js";
import { dateRange } from "../../utils/format.js";
import { textFilter } from "../../utils/search.js";

/* ───────────── Chi nhánh ───────────── */

/** Mọi chi nhánh, cũ nhất trước (chi nhánh đầu tiên là chi nhánh mặc định). */
export const branchesOrdered = (session) => Store.find({}, null, opts(session)).sort({ createdAt: 1, _id: 1 });

/** Chi nhánh mặc định = cửa hàng tạo sớm nhất; null khi chưa có cửa hàng nào. */
export const defaultBranch = (session) => Store.findOne({}, null, opts(session)).sort({ createdAt: 1, _id: 1 });

/** GET /admin/branches */
export async function listBranches() {
  const stores = await branchesOrdered();
  return stores.map((s, i) => ({ id: String(s._id), name: s.name, province: s.province, status: s.status, isDefault: i === 0 }));
}

/**
 * storeId gửi lên → chi nhánh; không gửi → chi nhánh mặc định (có thể null khi shop chưa có cửa hàng nào,
 * lúc đó kho chạy như trước: chỉ có tổng). storeId sai → 400 fields[field].
 */
export async function resolveBranch(storeId, session, field = "storeId") {
  if (!storeId) return defaultBranch(session);
  const s = await Store.findById(storeId, null, opts(session));
  if (!s) throw new ApiError("VALIDATION_ERROR", undefined, { fields: { [field]: "Chi nhánh không tồn tại." } });
  return s;
}

/* ───────────── Số lượng theo chi nhánh ───────────── */

async function rowsOf(sku, session) {
  const rows = await BranchStock.find({ sku }, null, opts(session));
  return new Map(rows.map((r) => [String(r.storeId), r.qty]));
}

/**
 * Sửa dần dữ liệu cũ: tồn ghi trước khi có chi nhánh (Σ chi nhánh < product.stock) được dồn vào chi nhánh mặc định.
 * Gọi TRƯỚC khi đổi product.stock trong cùng thao tác. Trả về Map storeId → qty sau khi sửa.
 */
export async function ensureBranchRows(sku, session) {
  const [p, rows] = [await Product.findOne({ sku }, "stock", opts(session)), await rowsOf(sku, session)];
  if (!p) return rows;
  const sum = [...rows.values()].reduce((s, n) => s + n, 0);
  if (sum < p.stock) {
    const d = await defaultBranch(session);
    if (d) {
      await BranchStock.updateOne({ sku, storeId: d._id }, { $inc: { qty: p.stock - sum } }, opts(session, { upsert: true }));
      rows.set(String(d._id), (rows.get(String(d._id)) ?? 0) + p.stock - sum);
    }
  }
  return rows;
}

/** Cộng (qty > 0) vào chi nhánh. */
export const addToBranch = (sku, storeId, qty, session) =>
  BranchStock.updateOne({ sku, storeId }, { $inc: { qty } }, opts(session, { upsert: true }));

/** Trừ khỏi chi nhánh, chỉ khi còn đủ. Trả về false nếu không đủ (ai đó vừa lấy mất). */
export async function takeFromBranch(sku, storeId, qty, session) {
  const r = await BranchStock.updateOne({ sku, storeId, qty: { $gte: qty } }, { $inc: { qty: -qty } }, opts(session));
  return r.modifiedCount === 1;
}

/**
 * Xuất bán (§8.2, §8.21): chọn chi nhánh để trừ `qty`. PICKUP lấy ở cửa hàng nhận trước, rồi chi nhánh mặc định,
 * rồi các chi nhánh còn nhiều hàng nhất. Phần thiếu (tồn bị kẹp về 0) ghi vào chi nhánh đầu tiên mà không trừ.
 * @returns {Promise<{ storeId, take, shortfall }[]>}
 */
export async function takeForSale(sku, qty, preferStoreId, session) {
  const branches = await branchesOrdered(session);
  if (!branches.length) return [];
  const rows = await ensureBranchRows(sku, session);
  const ids = branches.map((b) => String(b._id));
  const first = [preferStoreId && ids.includes(String(preferStoreId)) ? String(preferStoreId) : null, ids[0]].filter(Boolean);
  const rest = ids.filter((id) => !first.includes(id)).sort((a, b) => (rows.get(b) ?? 0) - (rows.get(a) ?? 0));
  const order = [...new Set([...first, ...rest])];

  const out = [];
  let left = qty;
  for (const id of order) {
    const take = Math.min(left, rows.get(id) ?? 0);
    if (take <= 0) continue;
    await BranchStock.updateOne({ sku, storeId: id }, { $inc: { qty: -take } }, opts(session));
    out.push({ storeId: id, take, shortfall: 0 });
    left -= take;
    if (!left) break;
  }
  if (left > 0) {
    const hit = out.find((x) => x.storeId === order[0]);
    if (hit) hit.shortfall = left;
    else out.unshift({ storeId: order[0], take: 0, shortfall: left });
  }
  return out;
}

/* ───────────── Bảng tồn sản phẩm × chi nhánh ───────────── */

/** GET /admin/stock/branches */
export async function branchMatrix(query) {
  const filter = query.q ? { $and: [textFilter(query.q)] } : {};
  const branches = await listBranches();
  const [products, total, rows, stockSum] = await Promise.all([
    Product.find(filter).sort({ sku: 1, _id: 1 }).skip(skipOf(query)).limit(query.limit),
    Product.countDocuments(filter),
    BranchStock.aggregate([{ $group: { _id: "$storeId", qty: { $sum: "$qty" } } }]),
    Product.aggregate([{ $group: { _id: null, n: { $sum: "$stock" } } }]),
  ]);
  const skus = products.map((p) => p.sku);
  const [cells, held] = await Promise.all([BranchStock.find({ sku: { $in: skus } }), heldBySku(skus)]);
  const def = branches[0]?.id;

  const items = products.map((p) => {
    const byBranch = Object.fromEntries(branches.map((b) => [b.id, 0]));
    for (const c of cells) if (c.sku === p.sku && String(c.storeId) in byBranch) byBranch[String(c.storeId)] = c.qty;
    // Tồn cũ chưa chia chi nhánh hiển thị ở chi nhánh mặc định (lần ghi kho kế tiếp sẽ lưu hẳn, §8.21)
    const split = Object.values(byBranch).reduce((s, n) => s + n, 0);
    if (def && split < p.stock) byBranch[def] += p.stock - split;
    const h = held.get(p.sku) ?? 0;
    return { sku: p.sku, name: p.name, ...(p.images?.[0] ? { image: p.images[0] } : {}), stock: p.stock, held: h, available: Math.max(0, p.stock - h), minStock: p.minStock, byBranch };
  });

  const totals = Object.fromEntries(branches.map((b) => [b.id, 0]));
  for (const r of rows) if (String(r._id) in totals) totals[String(r._id)] = r.qty;
  const all = stockSum[0]?.n ?? 0;
  const split = Object.values(totals).reduce((s, n) => s + n, 0);
  if (def && split < all) totals[def] += all - split;
  return { items, total, branches, totals: { ...totals, all } };
}

/* ───────────── Chuyển kho / xuất kho ───────────── */

async function loadLines(lines, session) {
  const products = await Product.find({ sku: { $in: lines.map((l) => l.sku) } }, null, opts(session));
  const bySku = new Map(products.map((p) => [p.sku, p]));
  const missing = Object.fromEntries(lines.flatMap((l, i) => (bySku.has(l.sku) ? [] : [[`lines[${i}].sku`, "Sản phẩm không tồn tại."]])));
  if (Object.keys(missing).length) throw new ApiError("VALIDATION_ERROR", undefined, { fields: missing });
  return bySku;
}

/** Kiểm tra đủ hàng ở chi nhánh cho mọi dòng, báo hết các dòng thiếu một lần. */
async function checkEnough(lines, storeId, session) {
  const short = [];
  for (const l of lines) {
    const rows = await ensureBranchRows(l.sku, session);
    const have = rows.get(String(storeId)) ?? 0;
    if (have < l.qty) short.push({ sku: l.sku, available: have });
  }
  if (short.length) throw new ApiError("INSUFFICIENT_STOCK", undefined, { items: short });
}

/** POST /admin/stock/transfers: tổng không đổi, mỗi dòng ghi OUT ở kho đi + IN ở kho đến (phiếu CK). */
export async function transferStock({ fromStoreId, toStoreId, lines, note }, staff) {
  return withTransaction(async (session) => {
    const from = await resolveBranch(fromStoreId, session, "fromStoreId");
    const to = await resolveBranch(toStoreId, session, "toStoreId");
    const bySku = await loadLines(lines, session);
    await checkEnough(lines, from._id, session);

    const slip = await slipCode("CK", session);
    const docs = [];
    for (const l of lines) {
      if (!(await takeFromBranch(l.sku, from._id, l.qty, session))) throw new ApiError("VERSION_CONFLICT");
      await addToBranch(l.sku, to._id, l.qty, session);
      const p = bySku.get(l.sku);
      docs.push(
        { slip, dir: "OUT", type: "TRANSFER", sku: l.sku, qty: -l.qty, unitCost: p.cost, note: `→ ${to.name}${note ? ` · ${note}` : ""}`, by: staff.name, storeId: from._id },
        { slip, dir: "IN", type: "TRANSFER", sku: l.sku, qty: l.qty, unitCost: p.cost, note: `← ${from.name}${note ? ` · ${note}` : ""}`, by: staff.name, storeId: to._id },
      );
    }
    await StockMove.create(docs, opts(session, { ordered: true }));
    const [transfer] = await StockTransfer.create(
      [{ slip, fromStoreId: from._id, toStoreId: to._id, fromName: from.name, toName: to.name, lines: lines.map((l) => ({ sku: l.sku, name: bySku.get(l.sku).name, qty: l.qty })), note: note ?? "", by: staff.name }],
      opts(session),
    );
    return { slip, transfer: transfer.toApi() };
  });
}

/** GET /admin/stock/transfers: lịch sử điều chuyển. */
export async function listTransfers(query) {
  const filter = {};
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ slip: rx }, { "lines.sku": rx }, { "lines.name": rx }];
  }
  if (query.storeId) filter.$and = [{ $or: [{ fromStoreId: query.storeId }, { toStoreId: query.storeId }] }];
  const range = dateRange(query.from, query.to);
  if (range) filter.createdAt = range;
  const [items, total] = await Promise.all([
    StockTransfer.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skipOf(query)).limit(query.limit),
    StockTransfer.countDocuments(filter),
  ]);
  return { items: items.map((t) => t.toApi()), total };
}

/** POST /admin/stock/exports: xuất khác (hỏng, quà tặng…) ở một chi nhánh, phiếu XH, OUT/ISSUE. */
export async function exportStock({ storeId, lines, reason }, staff) {
  return withTransaction(async (session) => {
    const branch = await resolveBranch(storeId, session);
    const bySku = await loadLines(lines, session);
    await checkEnough(lines, branch._id, session);
    const slip = await slipCode("XH", session);
    for (const l of lines) {
      if (!(await takeFromBranch(l.sku, branch._id, l.qty, session))) throw new ApiError("VERSION_CONFLICT");
      await Product.updateOne({ sku: l.sku }, { $inc: { stock: -l.qty } }, opts(session));
    }
    const moves = await StockMove.create(
      lines.map((l) => ({ slip, dir: "OUT", type: "ISSUE", sku: l.sku, qty: -l.qty, unitCost: bySku.get(l.sku).cost, note: reason, by: staff.name, storeId: branch._id })),
      opts(session, { ordered: true }),
    );
    return { slip, branch, moves: moves.map((m) => m.toApi()) };
  });
}

/** Chặn xóa cửa hàng khi chi nhánh còn hàng (§8.21). */
export const branchHasStock = (storeId) => BranchStock.exists({ storeId, qty: { $gt: 0 } });

// Kho: hàng đang giữ (§8.3), trừ/hoàn kho theo đơn (§8.2), tồn kho, thẻ kho, nhập mua, kiểm kho (§7.7).
import mongoose from "mongoose";
import { Product } from "../products/product.model.js";
import { Supplier } from "../suppliers/supplier.model.js";
import { StockMove } from "./stockMove.model.js";
import { slipCode } from "../counters/counter.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { withTransaction, opts } from "../../utils/transaction.js";
import { csv, skipOf, parseSort, escapeRegex } from "../../utils/query.js";
import { dateRange } from "../../utils/format.js";
import { textFilter } from "../../utils/search.js";
import { addToBranch, defaultBranch, ensureBranchRows, resolveBranch, takeForSale } from "../branches/branch.service.js";
import { BranchStock } from "../branches/branchStock.model.js";

export const HOLD_STATES = ["PENDING", "PROCESSING"];

/**
 * held(sku) = Σ qty trong đơn PENDING/PROCESSING chưa xuất kho.
 * Đọc thẳng collection "orders" để module sản phẩm không phụ thuộc vòng vào module đơn hàng.
 * @param {string[]} [skus] bỏ trống = tất cả
 * @returns {Promise<Map<string, number>>}
 */
export async function heldBySku(skus, session) {
  const match = { ship: { $in: HOLD_STATES }, stockOut: { $ne: true } };
  if (skus) match["items.sku"] = { $in: skus };
  const rows = await mongoose.connection
    .collection("orders")
    .aggregate(
      [
        { $match: match },
        { $unwind: "$items" },
        ...(skus ? [{ $match: { "items.sku": { $in: skus } } }] : []),
        { $group: { _id: "$items.sku", held: { $sum: "$items.qty" } } },
      ],
      session ? { session } : {},
    )
    .toArray();
  return new Map(rows.map((r) => [r._id, r.held]));
}

/** Gộp số lượng theo sku (một đơn có thể có 2 dòng cùng sku). */
const qtyBySku = (items) => items.reduce((m, x) => m.set(x.sku, (m.get(x.sku) ?? 0) + x.qty), new Map());

/**
 * Xuất kho cho đơn (lần đầu vào SHIPPING/DELIVERED): stock −= qty, sold += qty, ghi phiếu XK.
 * Stock không âm: kẹp về 0 và cảnh báo. Người gọi tự đặt order.stockOut và lưu đơn.
 */
export async function deductForOrder(order, session) {
  const slip = await slipCode("XK", session);
  for (const [sku, qty] of qtyBySku(order.items)) {
    const p = await Product.findOne({ sku }, null, opts(session));
    if (!p) continue;
    if (p.stock < qty) console.warn(`⚠️  ${order.code}: tồn ${sku} (${p.stock}) < ${qty}, kẹp về 0.`);
    // Trừ ở chi nhánh trước khi đổi tổng (§8.21): nhận tại cửa hàng → lấy ở cửa hàng đó trước
    const parts = await takeForSale(sku, qty, order.method === "PICKUP" ? order.storeId : null, session);
    await Product.updateOne(
      { _id: p._id },
      [{ $set: { stock: { $max: [0, { $subtract: ["$stock", qty] }] }, sold: { $add: ["$sold", qty] } } }],
      opts(session, { updatePipeline: true }),
    );
    const base = { slip, dir: "OUT", type: "SALE", sku, unitCost: p.cost, note: `Đơn ${order.code}`, by: "Hệ thống", orderCode: order.code };
    const docs = parts.length ? parts.map((x) => ({ ...base, qty: -(x.take + x.shortfall), storeId: x.storeId })) : [{ ...base, qty: -qty }];
    await StockMove.create(docs, opts(session, { ordered: true }));
  }
}

/** Hoàn kho khi hủy đơn đã xuất: stock += qty, sold −= qty, ghi phiếu TH, trả về đúng chi nhánh đã xuất. */
export async function restockForOrder(order, session) {
  const slip = await slipCode("TH", session);
  const sales = await StockMove.find({ orderCode: order.code, type: "SALE" }, null, opts(session));
  const def = await defaultBranch(session);
  for (const [sku, qty] of qtyBySku(order.items)) {
    const p = await Product.findOne({ sku }, null, opts(session));
    if (!p) continue;
    if (def) await ensureBranchRows(sku, session);
    // Chi nhánh → số lượng đã xuất cho đơn này; phần không rõ chi nhánh (phiếu cũ) trả về chi nhánh mặc định
    const back = new Map();
    let known = 0;
    for (const m of sales) {
      if (m.sku !== sku || !m.storeId) continue;
      back.set(String(m.storeId), (back.get(String(m.storeId)) ?? 0) - m.qty);
      known -= m.qty;
    }
    if (def && known < qty) back.set(String(def._id), (back.get(String(def._id)) ?? 0) + qty - known);
    await Product.updateOne(
      { _id: p._id },
      [{ $set: { stock: { $add: ["$stock", qty] }, sold: { $max: [0, { $subtract: ["$sold", qty] }] } } }],
      opts(session, { updatePipeline: true }),
    );
    const base = { slip, dir: "IN", type: "RETURN", sku, unitCost: p.cost, note: `Hủy đơn ${order.code}`, by: "Hệ thống", orderCode: order.code };
    const docs = [];
    for (const [storeId, n] of back) {
      if (n <= 0) continue;
      await addToBranch(sku, storeId, n, session);
      docs.push({ ...base, qty: n, storeId });
    }
    await StockMove.create(docs.length ? docs : [{ ...base, qty }], opts(session, { ordered: true }));
  }
}

/* ───────────── Admin: tồn kho & thẻ kho ───────────── */

/** GET /admin/inventory: { sku, name, stock, held, available, cost, value, minStock, status } + tổng giá trị tồn. */
/**
 * Đổi trả (§8.23) nhận hàng khách trả: stock += qty, sold −= qty ở chi nhánh mặc định, phiếu TH (IN / RETURN).
 * @param {{ code: string, orderCode: string, items: { sku: string, qty: number }[] }} ret
 */
export async function restockForReturn(ret, by, session) {
  const slip = await slipCode("TH", session);
  const def = await defaultBranch(session);
  for (const [sku, qty] of qtyBySku(ret.items)) {
    const p = await Product.findOne({ sku }, null, opts(session));
    if (!p) continue;
    if (def) {
      await ensureBranchRows(sku, session); // trước khi đổi tổng
      await addToBranch(sku, def._id, qty, session);
    }
    await Product.updateOne(
      { _id: p._id },
      [{ $set: { stock: { $add: ["$stock", qty] }, sold: { $max: [0, { $subtract: ["$sold", qty] }] } } }],
      opts(session, { updatePipeline: true }),
    );
    await StockMove.create(
      [{ slip, dir: "IN", type: "RETURN", sku, qty, unitCost: p.cost, note: `Đổi trả ${ret.code} · đơn ${ret.orderCode}`, by, orderCode: ret.orderCode, ...(def ? { storeId: def._id } : {}) }],
      opts(session),
    );
  }
}

/** Đổi trả hoàn tất dạng đổi hàng (§8.23): hàng thay thế xuất kho như bán (phiếu XK, OUT / SALE). */
export async function deductForExchange(ret, by, session) {
  const slip = await slipCode("XK", session);
  for (const [sku, qty] of qtyBySku(ret.items)) {
    const p = await Product.findOne({ sku }, null, opts(session));
    if (!p) continue;
    if (p.stock < qty) console.warn(`⚠️  ${ret.code}: tồn ${sku} (${p.stock}) < ${qty}, kẹp về 0.`);
    const parts = await takeForSale(sku, qty, null, session);
    await Product.updateOne(
      { _id: p._id },
      [{ $set: { stock: { $max: [0, { $subtract: ["$stock", qty] }] }, sold: { $add: ["$sold", qty] } } }],
      opts(session, { updatePipeline: true }),
    );
    const base = { slip, dir: "OUT", type: "SALE", sku, unitCost: p.cost, note: `Đổi hàng ${ret.code} · đơn ${ret.orderCode}`, by, orderCode: ret.orderCode };
    const docs = parts.length ? parts.map((x) => ({ ...base, qty: -(x.take + x.shortfall), storeId: x.storeId })) : [{ ...base, qty: -qty }];
    await StockMove.create(docs, opts(session, { ordered: true }));
  }
}

export async function listInventory(query) {
  const filter = {};
  if (query.q) Object.assign(filter, { $and: [textFilter(query.q)] });
  const sort = parseSort(query.sort, ["sku", "name", "stock", "cost", "updatedAt"], { sku: 1 });

  const [products, total, valueRows] = await Promise.all([
    Product.find(filter).sort({ ...sort, _id: 1 }).skip(skipOf(query)).limit(query.limit),
    Product.countDocuments(filter),
    Product.aggregate([{ $match: filter }, { $group: { _id: null, v: { $sum: { $multiply: ["$stock", "$cost"] } } } }]),
  ]);
  const held = await heldBySku(products.map((p) => p.sku));
  const items = products.map((p) => {
    const h = held.get(p.sku) ?? 0;
    return {
      sku: p.sku,
      name: p.name,
      stock: p.stock,
      held: h,
      available: Math.max(0, p.stock - h),
      cost: p.cost,
      value: p.stock * p.cost,
      minStock: p.minStock,
      status: p.status,
    };
  });
  return { items, total, totalValue: valueRows[0]?.v ?? 0 };
}

/** GET /admin/stock-moves: thẻ kho, mới nhất trước. */
export async function listMoves(query) {
  const filter = {};
  if (query.sku) filter.sku = query.sku;
  if (query.storeId) filter.storeId = query.storeId;
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ slip: rx }, { sku: rx }];
  }
  for (const k of ["dir", "type"]) {
    const v = csv(query[k]);
    if (v.length) filter[k] = { $in: v };
  }
  const range = dateRange(query.from, query.to);
  if (range) filter.createdAt = range;

  const [moves, total] = await Promise.all([
    StockMove.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skipOf(query)).limit(query.limit),
    StockMove.countDocuments(filter),
  ]);
  return { items: moves.map((m) => m.toApi()), total };
}

/* ───────────── Admin: nhập mua & kiểm kho ───────────── */

/**
 * POST /admin/stock/imports: stock += qty, cost = unitCost, ghi phiếu PN (IN/PURCHASE).
 * @returns {{ slip, supplier, moves }}
 */
export async function importStock({ supplierId, storeId, lines, note }, staff, outerSession) {
  const run = async (session) => {
    const supplier = await Supplier.findById(supplierId, null, opts(session));
    if (!supplier || supplier.status !== "ACTIVE") {
      throw new ApiError("VALIDATION_ERROR", undefined, { fields: { supplierId: "Nhà cung cấp không tồn tại hoặc đã ngừng hợp tác." } });
    }

    const products = await Product.find({ sku: { $in: lines.map((l) => l.sku) } }, null, opts(session));
    const bySku = new Map(products.map((p) => [p.sku, p]));
    const missing = Object.fromEntries(lines.flatMap((l, i) => (bySku.has(l.sku) ? [] : [[`lines[${i}].sku`, "Sản phẩm không tồn tại."]])));
    if (Object.keys(missing).length) throw new ApiError("VALIDATION_ERROR", undefined, { fields: missing });

    const branch = await resolveBranch(storeId, session); // null khi shop chưa có cửa hàng nào
    const slip = await slipCode("PN", session);
    for (const l of lines) {
      if (branch) {
        await ensureBranchRows(l.sku, session); // trước khi đổi tổng
        await addToBranch(l.sku, branch._id, l.qty, session);
      }
      // $inc: nhiều phiếu nhập song song vẫn cộng đúng
      await Product.updateOne({ sku: l.sku }, { $inc: { stock: l.qty }, $set: { cost: l.unitCost } }, opts(session));
    }
    const moves = await StockMove.create(
      lines.map((l) => ({
        slip,
        dir: "IN",
        type: "PURCHASE",
        sku: l.sku,
        qty: l.qty,
        unitCost: l.unitCost,
        note: note ? `${supplier.code} · ${note}` : supplier.code,
        by: staff.name,
        supplierId: supplier._id,
        storeId: branch?._id,
      })),
      opts(session, { ordered: true }),
    );
    return { slip, supplier, branch, moves: moves.map((m) => m.toApi()) };
  };
  // Gọi từ thao tác khác (nhận hàng đặt trước) thì chạy chung transaction của thao tác đó
  return outerSession !== undefined ? run(outerSession) : withTransaction(run);
}

/**
 * POST /admin/stock/adjustments: đặt stock = actual, ghi phiếu KK (ADJ/STOCKTAKE) với qty = chênh lệch.
 * Không lệch → { slip: null }, không ghi gì.
 */
export async function stocktake({ sku, actual, note, storeId }, staff) {
  return withTransaction(async (session) => {
    const p = await Product.findOne({ sku }, null, opts(session));
    if (!p) throw new ApiError("NOT_FOUND", "Không tìm thấy sản phẩm.");
    const branch = await resolveBranch(storeId, session);

    // Chưa có chi nhánh nào: kiểm kê trên tổng như trước
    if (!branch) {
      const old = p.stock;
      const diff = actual - old;
      if (diff === 0) return { slip: null, sku, old, actual };
      // Chỉ ghi nếu tồn chưa bị ai đổi kể từ lúc đọc
      const r = await Product.updateOne({ _id: p._id, stock: old }, { $set: { stock: actual } }, opts(session));
      if (r.matchedCount === 0) throw new ApiError("VERSION_CONFLICT");
      const slip = await slipCode("KK", session);
      const [move] = await StockMove.create([{ slip, dir: "ADJ", type: "STOCKTAKE", sku, qty: diff, unitCost: p.cost, note: note ?? "", by: staff.name }], opts(session));
      return { slip, sku, old, actual, move: move.toApi() };
    }

    // Kiểm kê từng kho (§7.7, §8.21): đếm ở một chi nhánh, tổng thay đổi đúng bằng chênh lệch
    const rows = await ensureBranchRows(sku, session);
    const old = rows.get(String(branch._id)) ?? 0;
    const diff = actual - old;
    if (diff === 0) return { slip: null, sku, old, actual, branch };
    const r = await BranchStock.updateOne({ sku, storeId: branch._id, qty: old }, { $set: { qty: actual } }, opts(session, { upsert: old === 0 }));
    if (r.matchedCount === 0 && !r.upsertedCount) throw new ApiError("VERSION_CONFLICT");
    await Product.updateOne({ _id: p._id }, { $inc: { stock: diff } }, opts(session));
    const slip = await slipCode("KK", session);
    const [move] = await StockMove.create(
      [{ slip, dir: "ADJ", type: "STOCKTAKE", sku, qty: diff, unitCost: p.cost, note: note ?? "", by: staff.name, storeId: branch._id }],
      opts(session),
    );
    return { slip, sku, old, actual, branch, move: move.toApi() };
  });
}

/** Tồn đầu kỳ khi tạo sản phẩm (§7.5): phiếu KK, ADJ/STOCKTAKE, note "Tồn đầu kỳ". */
export async function recordOpeningStock(product, by, session) {
  if (!product.stock) return null;
  const branch = await defaultBranch(session);
  if (branch) await ensureBranchRows(product.sku, session); // tồn đầu kỳ vào chi nhánh mặc định
  const slip = await slipCode("KK", session);
  await StockMove.create(
    [{ slip, dir: "ADJ", type: "STOCKTAKE", sku: product.sku, qty: product.stock, unitCost: product.cost, note: "Tồn đầu kỳ", by, storeId: branch?._id }],
    opts(session),
  );
  return slip;
}

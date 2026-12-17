// Chuyển dữ liệu cũ sang 3 module mới (API.md §8.19–8.21). Mỗi bước chạy lại nhiều lần vẫn an toàn.
import mongoose from "mongoose";
import { PaymentTransaction } from "../modules/payments/paymentTransaction.model.js";
import { WebhookLog } from "../modules/payments/webhookLog.model.js";
import { Preorder, ACTIVE_PREORDER } from "../modules/preorders/preorder.model.js";
import { adoptOrders } from "../modules/preorders/preorder.service.js";
import { nextSeq } from "../modules/counters/counter.service.js";
import { env } from "./env.js";

const col = (name) => mongoose.connection.db.collection(name);

/**
 * Tồn kho chung → tồn theo chi nhánh: phần tồn chưa chia (Σ chi nhánh < product.stock) dồn vào chi nhánh mặc định
 * (cửa hàng tạo sớm nhất); phiếu kho cũ chưa có chi nhánh gắn chi nhánh mặc định.
 */
export async function migrateBranchStock() {
  const [def] = await col("stores").find().sort({ createdAt: 1, _id: 1 }).limit(1).toArray();
  if (!def) return { split: 0, moves: 0 };
  const sums = new Map((await col("branch_stocks").aggregate([{ $group: { _id: "$sku", qty: { $sum: "$qty" } } }]).toArray()).map((r) => [r._id, r.qty]));
  let split = 0;
  for (const p of await col("products").find({ stock: { $gt: 0 } }, { projection: { sku: 1, stock: 1 } }).toArray()) {
    const diff = p.stock - (sums.get(p.sku) ?? 0);
    if (diff <= 0) continue;
    await col("branch_stocks").updateOne({ sku: p.sku, storeId: def._id }, { $inc: { qty: diff }, $set: { updatedAt: new Date() } }, { upsert: true });
    split += 1;
  }
  const moves = await col("stock_moves").updateMany({ storeId: { $exists: false } }, { $set: { storeId: def._id } });
  return { split, moves: moves.modifiedCount };
}

/** Đơn đã thanh toán / đang chờ chuyển khoản trước khi có module thanh toán → giao dịch nguồn MIGRATION. */
export async function migratePayments() {
  const have = new Set(await col("payment_transactions").distinct("orderCode"));
  const orders = await col("orders")
    .find({ $or: [{ paid: { $in: ["PAID", "DEPOSITED", "REFUNDED"] } }, { paid: "UNPAID", payment: "VIETQR", ship: { $ne: "CANCELLED" } }] })
    .toArray();
  const events = await col("payment_events").find({ result: "PAID" }).toArray();
  const eventOf = new Map(events.map((e) => [e.orderCode, e]));
  let created = 0;
  for (const o of orders) {
    if (have.has(o.code)) continue;
    const ev = eventOf.get(o.code);
    const deposit = o.depositDue != null && o.depositDue < o.total;
    const at = ev?.createdAt ?? o.updatedAt ?? o.createdAt;
    const base = { orderCode: o.code, method: o.payment, source: "MIGRATION", by: "Hệ thống", note: "Chuyển từ dữ liệu cũ" };
    const docs = [];
    if (o.paid === "UNPAID") {
      docs.push({ ...base, kind: deposit ? "DEPOSIT" : "FULL", amountDue: o.depositDue ?? o.total, status: "PENDING", expiresAt: new Date(o.createdAt.getTime() + env.PAYMENT_EXPIRE_HOURS * 3600_000) });
    } else {
      const amount = o.paid === "PAID" ? o.total : o.depositDue ?? o.total;
      const kind = o.paid === "PAID" || !deposit ? "FULL" : "DEPOSIT";
      const bankRef = ev?.transactionId?.replace(/^vnpay:/, "");
      docs.push({ ...base, kind, amountDue: amount, amountReceived: amount, status: "SUCCESS", paidAt: at, bankRef });
      if (o.paid === "REFUNDED") docs.push({ ...base, kind: "REFUND", amountDue: amount, amountReceived: amount, status: "SUCCESS", paidAt: o.updatedAt ?? at });
    }
    for (const d of docs) {
      await PaymentTransaction.create({ ...d, code: `GD${String(await nextSeq("GD")).padStart(6, "0")}`, createdAt: d.paidAt ?? o.createdAt });
      created += 1;
    }
  }

  // Lịch sử webhook: các sự kiện đã xử lý trước đây
  const done = new Set((await WebhookLog.find({ migratedFrom: { $exists: true } }).select("+migratedFrom").lean()).map((l) => String(l.migratedFrom)));
  const logs = (await col("payment_events").find().toArray())
    .filter((e) => !done.has(String(e._id)))
    .map((e) => ({
      provider: e.provider === "vnpay" ? "vnpay" : "vietqr",
      channel: e.provider === "vnpay" ? "IPN" : "WEBHOOK",
      transactionId: e.transactionId,
      orderCode: e.orderCode,
      amount: e.amount,
      signatureOk: true,
      result: e.result === "PAID" ? "PAID" : e.orderCode ? "IGNORED" : "NOT_FOUND",
      message: e.reason ?? "Đã ghi nhận",
      payload: { addInfo: e.addInfo },
      migratedFrom: e._id,
      createdAt: e.createdAt ?? new Date(),
    }));
  if (logs.length) await WebhookLog.collection.insertMany(logs);
  return { created, logs: logs.length };
}

/** Sản phẩm đặt cọc chưa có đợt → mở đợt OPEN (không giới hạn suất, không hoàn cọc) và gắn các đơn đặt cọc cũ. */
export async function migratePreorders() {
  const products = await col("products").find({ isPreorder: true, deposit: { $gt: 0 } }).toArray();
  let created = 0;
  for (const p of products) {
    let c = await Preorder.findOne({ sku: p.sku, status: { $in: ACTIVE_PREORDER } });
    if (!c) {
      const expectedAt = /^\d{4}-\d{2}$/.test(p.releaseDate ?? "") ? new Date(`${p.releaseDate}-01T00:00:00+07:00`) : new Date(Date.now() + 90 * 864e5);
      c = await Preorder.create({
        code: `DT${String(await nextSeq("DT")).padStart(4, "0")}`,
        sku: p.sku,
        productName: p.name,
        image: p.images?.[0],
        deposit: p.deposit,
        expectedAt,
        slots: 0,
        cancelPolicy: { refundPercent: 0, note: "" },
        note: "Tạo tự động từ sản phẩm đặt cọc có sẵn",
        createdBy: "Hệ thống",
      });
      created += 1;
    }
    await adoptOrders(c, null);
  }
  return { created };
}

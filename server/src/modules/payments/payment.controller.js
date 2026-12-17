import * as service from "./payment.service.js";
import { ok, created, paged } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";
import { vnd } from "../../utils/format.js";

const T = "Thanh toán";

export async function list(req, res) {
  const { items, total, counts, sums } = await service.list(req.query);
  paged(res, items, { ...req.query, total }, { counts, sums });
}

export async function orderSummary(req, res) {
  ok(res, await service.orderSummary(req.params.code));
}

export async function collect(req, res) {
  const r = await service.collect(req.params.code, req.body, req.staff);
  await audit(req, "Ghi nhận thanh toán", T, `${r.transaction.code} · ${req.params.code} · ${vnd(req.body.amount)}₫`);
  created(res, { transaction: r.transaction, order: r.order });
}

export async function refund(req, res) {
  const r = await service.refund(req.body, req.staff);
  await audit(req, "Hoàn tiền", T, `${r.transaction.code} · ${req.body.orderCode} · ${vnd(req.body.amount)}₫ · ${req.body.reason}`);
  created(res, r);
}

export async function reconcile(req, res) {
  const tx = await service.reconcile(req.params.id, req.body, req.staff);
  await audit(req, tx.reconciled ? "Đối soát giao dịch" : "Bỏ đối soát giao dịch", T, `${tx.code} · ${tx.orderCode}${req.body.note ? ` · ${req.body.note}` : ""}`);
  ok(res, tx);
}

export async function reconciliation(req, res) {
  ok(res, await service.reconciliation(req.query));
}

export async function webhooks(req, res) {
  const { items, total } = await service.listWebhooks(req.query);
  paged(res, items, { ...req.query, total });
}

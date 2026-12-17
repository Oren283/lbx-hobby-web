import * as service from "./preorder.service.js";
import { ok, created } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";
import { vnd } from "../../utils/format.js";

const T = "Đặt trước";
const STATUS_ACTION = { OPEN: "Mở lại nhận cọc", CLOSED: "Đóng nhận cọc", RELEASED: "NCC phát hành" };

export async function list(req, res) {
  ok(res, await service.list(req.query));
}

export async function get(req, res) {
  ok(res, await service.get(req.params.id));
}

export async function create(req, res) {
  const c = await service.create(req.body, req.staff);
  await audit(req, "Mở đợt đặt trước", T, `${c.code} · ${c.sku} · cọc ${vnd(c.deposit)}₫ · ${c.slots || "không giới hạn"} suất`);
  created(res, c);
}

export async function update(req, res) {
  const c = await service.update(req.params.id, req.body);
  await audit(req, "Cập nhật đợt đặt trước", T, `${c.code} · ${c.sku}`);
  ok(res, c);
}

export async function setStatus(req, res) {
  const c = await service.setStatus(req.params.id, req.body.status, req.staff);
  await audit(req, STATUS_ACTION[req.body.status], T, `${c.code} · ${c.sku}`);
  ok(res, c);
}

export async function receive(req, res) {
  const r = await service.receive(req.params.id, req.body, req.staff);
  await audit(req, "Nhập hàng đặt trước", T, `${r.campaign.code} · ${r.slip} · ${r.campaign.sku} × ${req.body.qty}${r.branch ? ` @ ${r.branch.name}` : ""}`);
  created(res, { campaign: r.campaign, slip: r.slip });
}

export async function notify(req, res) {
  const r = await service.notify(req.params.id, req.staff);
  await audit(req, "Thông báo trả phần còn lại", T, `${r.campaign.code} · ${r.notified} đơn`);
  ok(res, r);
}

export async function confirmDeposit(req, res) {
  const r = await service.confirmDeposit(req.params.id, req.params.code, req.staff);
  await audit(req, "Xác nhận cọc", T, `${req.params.code} · ${r.transaction.code} · ${vnd(r.transaction.amountReceived)}₫`);
  ok(res, r);
}

export async function cancelOrder(req, res) {
  const r = await service.cancelOrder(req.params.id, req.params.code, req.body.reason, req.staff);
  await audit(req, "Hủy cọc", T, `${r.campaign.code} · ${req.params.code} · ${req.body.reason} · hoàn ${vnd(r.refunded)}₫`);
  ok(res, r);
}

export async function complete(req, res) {
  const c = await service.complete(req.params.id);
  await audit(req, "Hoàn tất đợt đặt trước", T, `${c.code} · ${c.sku}`);
  ok(res, c);
}

export async function cancel(req, res) {
  const c = await service.cancel(req.params.id);
  await audit(req, "Hủy đợt đặt trước", T, `${c.code} · ${c.sku}`);
  ok(res, c);
}

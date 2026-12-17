import * as service from "./return.service.js";
import { ok, created, paged } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";
import { RETURN_LABEL } from "../../constants/enums.js";

/* ───── Storefront: /orders/:code/returns ───── */

export async function listForOrder(req, res) {
  ok(res, await service.listForOrder(req.params.code, req.query.key, req.customer));
}

export async function create(req, res) {
  created(res, await service.create(req.params.code, req.query.key, req.customer, req.body));
}

/* ───── Admin: /admin/returns ───── */

export async function listAdmin(req, res) {
  const { items, total, counts } = await service.listAdmin(req.query);
  paged(res, items, { ...req.query, total }, { counts });
}

export async function setStatus(req, res) {
  const r = await service.setStatus(req.params.code, req.body, req.staff);
  await audit(req, "Cập nhật đổi trả", "Đơn hàng", `${r.code} (${r.orderCode}): ${RETURN_LABEL[r.status]}`);
  ok(res, r);
}

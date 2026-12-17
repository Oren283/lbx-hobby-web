import * as service from "./branch.service.js";
import { ok, created, paged } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";

// Cùng đối tượng nhật ký với trang Kho hàng để /nhat-ky lọc chung
const T = "Kho hàng";

export async function listBranches(_req, res) {
  ok(res, await service.listBranches());
}

export async function matrix(req, res) {
  const { items, total, branches, totals } = await service.branchMatrix(req.query);
  paged(res, items, { ...req.query, total }, { branches, totals });
}

export async function transfer(req, res) {
  const r = await service.transferStock(req.body, req.staff);
  await audit(req, "Chuyển kho", T, `${r.slip} · ${r.transfer.fromName} → ${r.transfer.toName} · ${r.transfer.lines.length} dòng`);
  created(res, r);
}

export async function listTransfers(req, res) {
  const { items, total } = await service.listTransfers(req.query);
  paged(res, items, { ...req.query, total });
}

export async function exportStock(req, res) {
  const { slip, branch, moves } = await service.exportStock(req.body, req.staff);
  await audit(req, "Xuất kho", T, `${slip} · ${branch.name} · ${moves.length} dòng · ${req.body.reason}`);
  created(res, { slip, moves });
}

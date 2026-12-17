import * as service from "./inventory.service.js";
import { ok, created, paged } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";

// Chuỗi audit giống admin/app/(panel)/kho-hang/page.tsx
const T = "Kho hàng";

export async function listInventory(req, res) {
  const { items, total, totalValue } = await service.listInventory(req.query);
  paged(res, items, { ...req.query, total }, { totalValue });
}

export async function listMoves(req, res) {
  const { items, total } = await service.listMoves(req.query);
  paged(res, items, { ...req.query, total });
}

export async function importStock(req, res) {
  const { slip, supplier, moves } = await service.importStock(req.body, req.staff);
  await audit(req, "Nhập kho", T, `${slip} · ${supplier.name} · ${moves.length} dòng`);
  created(res, { slip, moves });
}

export async function stocktake(req, res) {
  const r = await service.stocktake(req.body, req.staff);
  if (!r.slip) return ok(res, { slip: null });
  await audit(req, "Kiểm kho", T, `${r.slip} · ${r.sku}${r.branch ? ` @ ${r.branch.name}` : ""}: ${r.old} → ${r.actual}`);
  created(res, { slip: r.slip, move: r.move });
}

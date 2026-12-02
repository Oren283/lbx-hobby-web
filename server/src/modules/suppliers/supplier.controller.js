import * as service from "./supplier.service.js";
import { ok, created } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";

// Chuỗi audit giống admin/app/(panel)/nha-cung-cap/page.tsx
const T = "Nhà cung cấp";

export async function list(req, res) {
  ok(res, await service.list(req.query));
}

export async function create(req, res) {
  const s = await service.create(req.body);
  await audit(req, "Thêm nhà cung cấp", T, s.name);
  created(res, { ...s.toJSON(), importCount: 0 });
}

export async function update(req, res) {
  const s = await service.update(req.params.id, req.body);
  await audit(req, "Cập nhật nhà cung cấp", T, s.name);
  ok(res, s.toJSON());
}

export async function remove(req, res) {
  const { supplier, result } = await service.remove(req.params.id);
  if (result === "deactivated") await audit(req, "Ngừng hợp tác", T, `${supplier.name} (đã có phiếu nhập)`);
  else await audit(req, "Xóa nhà cung cấp", T, supplier.name);
  ok(res, { result });
}

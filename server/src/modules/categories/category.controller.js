import * as service from "./category.service.js";
import { ok, created, noContent } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";

const T = "Danh mục";

export async function listPublic(_req, res) {
  ok(res, await service.listPublic());
}

export async function listAdmin(_req, res) {
  ok(res, await service.listAdmin());
}

export async function create(req, res) {
  const cat = await service.create(req.body);
  await audit(req, "Thêm danh mục", T, cat.name);
  created(res, cat.toApi());
}

export async function update(req, res) {
  const cat = await service.update(req.params.id, req.body);
  await audit(req, "Sửa danh mục", T, cat.name);
  ok(res, cat.toApi());
}

export async function remove(req, res) {
  const cat = await service.remove(req.params.id);
  await audit(req, "Xóa danh mục", T, cat.name);
  noContent(res);
}

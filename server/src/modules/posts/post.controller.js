import * as service from "./post.service.js";
import { ok, created, paged, noContent } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";

// Chuỗi audit giống admin/app/(panel)/tin-tuc/page.tsx
const T = "Tin tức";

export async function listPublic(req, res) {
  const { items, total } = await service.listPublic(req.query);
  paged(res, items, { ...req.query, total });
}

export async function getPublic(req, res) {
  ok(res, await service.getPublic(req.params.slug));
}

export async function listAdmin(req, res) {
  const { items, total } = await service.listAdmin(req.query);
  paged(res, items, { ...req.query, total });
}

export async function getAdmin(req, res) {
  ok(res, await service.getAdmin(req.params.slug));
}

export async function create(req, res) {
  const p = await service.create(req.body, req.staff.name);
  await audit(req, "Thêm bài viết", T, p.title.slice(0, 60));
  created(res, p.toJSON());
}

export async function update(req, res) {
  const p = await service.update(req.params.slug, req.body);
  await audit(req, "Cập nhật bài viết", T, p.title.slice(0, 60));
  ok(res, p.toJSON());
}

export async function remove(req, res) {
  const p = await service.remove(req.params.slug);
  await audit(req, "Xóa bài viết", T, p.title.slice(0, 60));
  noContent(res);
}

import * as service from "./review.service.js";
import { ok, created, paged, noContent } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";

// Chuỗi audit giống admin/app/(panel)/danh-gia/page.tsx
const T = "Đánh giá";
const detail = (r) => `${r.user} · ${r.star}★ · ${r.sku}`;

export async function listForProduct(req, res) {
  const { items, total, summary } = await service.listForProduct(req.params.slug, req.query);
  paged(res, items, { ...req.query, total }, { summary });
}

export async function eligibility(req, res) {
  ok(res, await service.eligibilityFor(req.params.slug, req.customer));
}

export async function create(req, res) {
  created(res, await service.create(req.params.slug, req.body, req.customer));
}

export async function listAdmin(req, res) {
  const { items, total, counts } = await service.listAdmin(req.query);
  paged(res, items, { ...req.query, total }, { counts });
}

export async function patch(req, res) {
  const { review, actions } = await service.patch(req.params.id, req.body);
  for (const a of actions) await audit(req, a, T, detail(review));
  ok(res, review);
}

export async function remove(req, res) {
  const r = await service.remove(req.params.id);
  await audit(req, "Xóa đánh giá", T, `${r.user} · ${r.sku}`);
  noContent(res);
}

import * as service from "./product.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { ok, created, paged } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";

const T = "Sản phẩm";
const STATUS_LABEL = { ACTIVE: "Đang bán", HIDDEN: "Ẩn", DISCONTINUED: "Ngừng bán" };

/* ───── Storefront ───── */

export async function listPublic(req, res) {
  const { items, total, facets } = await service.listPublic(req.query);
  paged(res, items, { ...req.query, total }, { facets });
}

export async function getPublic(req, res) {
  ok(res, await service.getPublic(req.params.slug));
}

export async function related(req, res) {
  ok(res, await service.related(req.params.slug, req.query.limit));
}

export async function availability(req, res) {
  ok(res, await service.availability(req.params.slug));
}

export async function similarPrice(req, res) {
  ok(res, await service.similarPrice(req.params.slug, req.query.limit));
}

/* ───── Admin ───── */

export async function listAdmin(req, res) {
  const { items, total } = await service.listAdmin(req.query);
  paged(res, items, { ...req.query, total });
}

export async function getAdmin(req, res) {
  ok(res, await service.getAdmin(req.params.sku));
}

export async function create(req, res) {
  const p = await service.create(req.body, req.staff.name);
  await audit(req, "Thêm sản phẩm", T, `${p.sku} · ${p.name}`);
  created(res, p.toAdmin());
}

export async function update(req, res) {
  const p = await service.update(req.params.sku, req.body);
  await audit(req, "Sửa sản phẩm", T, `${p.sku} · ${p.name}`);
  ok(res, p.toAdmin());
}

export async function bulkStatus(req, res) {
  const result = await service.bulkStatus(req.body.skus, req.body.status);
  // Ghi rõ mã sản phẩm + nhãn tiếng Việt như admin cũ, để tra được "ai ẩn sản phẩm nào"
  const skus = req.body.skus;
  const list = skus.length > 10 ? `${skus.slice(0, 10).join(", ")} và ${skus.length - 10} sản phẩm khác` : skus.join(", ");
  await audit(req, "Đổi trạng thái", T, `${list} → ${STATUS_LABEL[req.body.status]}`);
  ok(res, result);
}

export async function bulkDelete(req, res) {
  const result = await service.removeMany(req.body.skus);
  await audit(req, "Xóa sản phẩm", T, [...result.deleted, ...result.discontinued.map((s) => `${s} (ngừng bán)`)].join(", "));
  ok(res, result);
}

export async function remove(req, res) {
  const { deleted, discontinued } = await service.removeMany([req.params.sku]);
  if (!deleted.length && !discontinued.length) throw new ApiError("NOT_FOUND", "Không tìm thấy sản phẩm.");
  const result = deleted.length ? "deleted" : "discontinued";
  await audit(req, "Xóa sản phẩm", T, `${req.params.sku}${result === "discontinued" ? " (ngừng bán)" : ""}`);
  ok(res, { result });
}

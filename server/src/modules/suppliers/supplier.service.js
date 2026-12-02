import { Supplier } from "./supplier.model.js";
import { StockMove } from "../inventory/stockMove.model.js";
import { nextSeq } from "../counters/counter.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { csv, escapeRegex } from "../../utils/query.js";

const notFound = () => new ApiError("NOT_FOUND", "Không tìm thấy nhà cung cấp.");
const codeTaken = () => new ApiError("CONFLICT", "Mã nhà cung cấp đã tồn tại.", { fields: { code: "Đã tồn tại." } });

/** GET /admin/suppliers: kèm importCount = số phiếu nhập (PN) của từng nhà cung cấp. */
export async function list(query) {
  const filter = {};
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ code: rx }, { name: rx }, { contact: rx }, { phone: rx }, { email: rx }];
  }
  const statuses = csv(query.status);
  if (statuses.length) filter.status = { $in: statuses };

  const [suppliers, counts] = await Promise.all([
    Supplier.find(filter).sort({ code: 1 }),
    StockMove.aggregate([
      { $match: { type: "PURCHASE", supplierId: { $ne: null } } },
      { $group: { _id: { s: "$supplierId", slip: "$slip" } } },
      { $group: { _id: "$_id.s", n: { $sum: 1 } } },
    ]),
  ]);
  const bySupplier = new Map(counts.map((c) => [String(c._id), c.n]));
  return suppliers.map((s) => ({ ...s.toJSON(), importCount: bySupplier.get(String(s._id)) ?? 0 }));
}

/** Mã tự sinh NCC004…, bỏ qua mã đã có người nhập tay. */
async function generateCode() {
  for (;;) {
    const code = `NCC${String(await nextSeq("NCC")).padStart(3, "0")}`;
    if (!(await Supplier.exists({ code }))) return code;
  }
}

export async function create(input) {
  if (input.code && (await Supplier.exists({ code: input.code }))) throw codeTaken();
  return Supplier.create({ ...input, code: input.code || (await generateCode()) });
}

export async function update(id, patch) {
  const s = await Supplier.findById(id);
  if (!s) throw notFound();
  if (patch.code && patch.code !== s.code && (await Supplier.exists({ code: patch.code }))) throw codeTaken();
  s.set(patch);
  await s.save();
  return s;
}

/** API.md §8.7: đã có phiếu nhập → INACTIVE, chưa có → xóa hẳn. */
export async function remove(id) {
  const s = await Supplier.findById(id);
  if (!s) throw notFound();
  if (await StockMove.exists({ supplierId: s._id, type: "PURCHASE" })) {
    s.status = "INACTIVE";
    await s.save();
    return { supplier: s, result: "deactivated" };
  }
  await s.deleteOne();
  return { supplier: s, result: "deleted" };
}

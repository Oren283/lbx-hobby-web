import { Store } from "./store.model.js";
import { Order } from "../orders/order.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { branchHasStock } from "../branches/branch.service.js";

const notFound = () => new ApiError("NOT_FOUND", "Không tìm thấy cửa hàng.");

export const list = async () => (await Store.find().sort({ province: 1, name: 1 })).map((s) => s.toJSON());

export async function create(input) {
  // Không có mapQuery → dùng địa chỉ cho Google Maps
  return Store.create({ ...input, mapQuery: input.mapQuery || input.address });
}

export async function update(id, patch) {
  const s = await Store.findById(id);
  if (!s) throw notFound();
  s.set(patch);
  await s.save();
  return s;
}

/** API.md §7.12 / §8.7: còn đơn nhận tại cửa hàng chưa xong → 409 IN_USE. */
export async function remove(id) {
  const s = await Store.findById(id);
  if (!s) throw notFound();
  if (await Order.exists({ method: "PICKUP", storeId: s._id, ship: { $nin: ["DELIVERED", "CANCELLED"] } })) {
    throw new ApiError("IN_USE", "Cửa hàng còn đơn nhận tại cửa hàng chưa hoàn tất, không thể xóa. Hãy chuyển sang “Đóng cửa”.");
  }
  if (await branchHasStock(s._id)) {
    throw new ApiError("IN_USE", "Chi nhánh còn hàng trong kho, không thể xóa. Hãy chuyển hết hàng sang chi nhánh khác trước.");
  }
  await s.deleteOne();
  return s;
}

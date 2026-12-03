// Tài khoản khách hàng đang đăng nhập (API.md §6.1: /me).
import { Customer } from "./customer.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { ok, noContent } from "../../utils/response.js";
import { revokeAll } from "../auth/session.service.js";
import { REALMS } from "../../utils/tokens.js";
import { Product } from "../products/product.model.js";
import { publicBySkus } from "../products/product.service.js";

export async function getMe(req, res) {
  ok(res, (await Customer.findById(req.customer._id).select("+passwordHash")).toMe());
}

export async function updateMe(req, res) {
  const { name, phone } = req.body;
  if (name !== undefined) req.customer.name = name;
  if (phone !== undefined) req.customer.phone = phone || undefined;
  await req.customer.save();
  ok(res, req.customer.toUser());
}

/* ───── Wishlist (API.md §6.6) ───── */

/** Mới thêm trước. Sản phẩm đã ẩn/ngừng bán vẫn nằm trong danh sách nhưng không trả về. */
export async function getWishlist(req, res) {
  ok(res, await publicBySkus([...req.customer.wishlist].reverse()));
}

export async function addWish(req, res) {
  if (!(await Product.exists({ sku: req.params.sku }))) throw new ApiError("NOT_FOUND", "Không tìm thấy sản phẩm.");
  await Customer.updateOne({ _id: req.customer._id }, { $addToSet: { wishlist: req.params.sku } }); // idempotent
  noContent(res);
}

export async function removeWish(req, res) {
  await Customer.updateOne({ _id: req.customer._id }, { $pull: { wishlist: req.params.sku } });
  noContent(res);
}

export async function changePassword(req, res) {
  const customer = await Customer.findById(req.customer._id).select("+passwordHash");
  // Tài khoản tạo bằng Google chưa có mật khẩu: đặt mật khẩu lần đầu, không cần mật khẩu cũ
  if (customer.passwordHash && !(await customer.checkPassword(req.body.currentPassword))) throw new ApiError("INVALID_CREDENTIALS", "Mật khẩu hiện tại không đúng.");

  await customer.setPassword(req.body.newPassword);
  await customer.save();
  // Đăng xuất các phiên khác, giữ phiên hiện tại
  await revokeAll("customer", customer._id, req.cookies?.[REALMS.customer.cookie]);
  noContent(res);
}

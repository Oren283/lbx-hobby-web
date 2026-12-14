// Công cụ tra đơn của LBX Bot (API.md §6.8). Chỉ trả đơn của chính người đang hỏi:
// đơn của tài khoản đang đăng nhập, hoặc đơn khách vãng lai kèm đúng accessKey (cùng quy tắc GET /orders/:code).
// Không đưa tên, SĐT, email, địa chỉ, ghi chú cho Gemini.
import { findForViewer, listMine } from "../orders/order.service.js";
import { Product } from "../products/product.model.js";
import { SHIP_LABEL, PAY_LABEL } from "../../constants/enums.js";

const day = (d) => new Date(d).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

async function ownOrders(customer, orderKeys) {
  const mine = customer ? (await listMine(customer, { page: 1, limit: 5 })).items : [];
  const guest = await Promise.all(orderKeys.map(({ code, key }) => findForViewer(code, key, customer).catch(() => null)));
  const byCode = new Map([...mine, ...guest.filter(Boolean)].map((o) => [o.code, o]));
  return [...byCode.values()].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5);
}

export const ordersTool = ({ customer, orderKeys = [] }) => ({
  name: "don_hang_cua_toi",
  description: "Các đơn hàng gần nhất của chính khách đang chat: trạng thái, thanh toán, sản phẩm (kể cả hàng order / đặt trước), mã vận đơn.",
  run: async () => {
    const orders = await ownOrders(customer, orderKeys);
    if (!orders.length) return { daDangNhap: Boolean(customer), donHang: [] };
    const skus = orders.flatMap((o) => o.items.map((i) => i.sku));
    const products = new Map((await Product.find({ sku: { $in: skus } }).select("sku isPreorder releaseDate").lean()).map((p) => [p.sku, p]));
    return {
      daDangNhap: Boolean(customer),
      donHang: orders.map((o) => ({
        maDon: o.code,
        ngayDat: day(o.createdAt),
        trangThai: SHIP_LABEL[o.ship],
        thanhToan: PAY_LABEL[o.paid],
        sanPham: o.items.map((i) => {
          const p = products.get(i.sku);
          const hangOrder = Boolean(i.deposit || p?.isPreorder);
          return { ten: i.name, soLuong: i.qty, ...(hangOrder ? { hangOrder: true, ...(p?.releaseDate ? { duKienVe: day(p.releaseDate) } : {}) } : {}) };
        }),
        tongTien: o.total,
        ...(o.depositDue ? { tienCoc: o.depositDue } : {}),
        ...(o.track ? { donViVanChuyen: o.carrier, maVanDon: o.track } : {}),
        ...(o.cancelReason ? { lyDoHuy: o.cancelReason } : {}),
      })),
    };
  },
});

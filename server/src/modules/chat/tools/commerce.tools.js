// Công cụ mua hàng của LBX Bot (API.md §6.8 Tool registry): khuyến mãi, giỏ hàng, đơn hàng, thanh toán.
// Đơn hàng / thanh toán: chỉ đơn của chính người đang hỏi (tài khoản đăng nhập, hoặc đơn khách vãng lai kèm đúng
// accessKey, cùng quy tắc GET /orders/:code). Không đưa tên, SĐT, email, địa chỉ, ghi chú cho Gemini.
import { z } from "zod";
import { listPublic, publicBySkus } from "../../products/product.service.js";
import { listPublic as listPromos } from "../../promos/promo.service.js";
import { priceCart } from "../../orders/pricing.service.js";
import { findForViewer, listMine } from "../../orders/order.service.js";
import { Order } from "../../orders/order.model.js";
import { vnpayEnabled } from "../../orders/vnpay.js";
import { moneyOf } from "../../payments/payment.service.js";
import { Product } from "../../products/product.model.js";
import { ApiError } from "../../../utils/ApiError.js";
import { SHIP_LABEL, PAY_LABEL } from "../../../constants/enums.js";
import { saleOf, str } from "./shared.js";

const day = (d) => new Date(d).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const METHOD = { VIETQR: "Chuyển khoản VietQR", VNPAY: "VNPay", COD: "Thanh toán khi nhận hàng (COD)" };

/** Tối đa 5 đơn gần nhất của chính khách (tài khoản + đơn vãng lai có accessKey đúng). */
async function ownOrders({ customer, orderKeys = [] }) {
  const mine = customer ? (await listMine(customer, { page: 1, limit: 5 })).items : [];
  const guest = await Promise.all(orderKeys.map(({ code, key }) => findForViewer(code, key, customer).catch(() => null)));
  const byCode = new Map([...mine, ...guest.filter(Boolean)].map((o) => [o.code, o]));
  return [...byCode.values()].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5);
}

/** Phương thức thanh toán shop đang nhận (§6.5, §8.15, §8.17). */
const paymentMethods = () => [
  "Chuyển khoản VietQR (ghi mã đơn trong nội dung chuyển khoản)",
  ...(vnpayEnabled() ? ["VNPay (thẻ ATM, Visa/Master, QR ngân hàng)"] : []),
  "Thanh toán khi nhận hàng (COD), không áp dụng cho đơn có hàng đặt trước",
];

const lineSchema = z.object({ sku: str(40).min(1), qty: z.coerce.number().int().min(1).max(999).catch(1) });

export const commerceFunctions = [
  {
    tool: "PromotionTool",
    name: "san_pham_flash_sale",
    description: "Các sản phẩm đang flash sale ngay lúc này: giá sale, giá thường, giờ kết thúc.",
    run: async (_args, ctx) => {
      const { items, total } = await listPublic({ flashOnly: true, sort: "bestselling", page: 1, limit: 20 });
      for (const p of items) ctx.found.set(p.sku, p);
      return { total, items: items.map((p) => ({ name: p.name, brand: p.brand, price: p.price, available: p.available, ...saleOf(p) })) };
    },
  },
  {
    tool: "PromotionTool",
    name: "ma_giam_gia",
    description: "Các mã giảm giá khách đang dùng được: loại, mức giảm, đơn tối thiểu, hạn dùng.",
    run: async () => ({ items: await listPromos() }),
  },
  {
    tool: "CartTool",
    name: "tinh_tien",
    description: "Tính thử tổng tiền một giỏ hàng (tạm tính, giảm giá, phí ship, tiền cọc nếu có hàng đặt trước). Không đặt hàng.",
    parameters: {
      type: "OBJECT",
      properties: {
        items: { type: "ARRAY", items: { type: "OBJECT", properties: { sku: { type: "STRING" }, qty: { type: "INTEGER" } }, required: ["sku", "qty"] } },
        method: { type: "STRING", description: "SHIP (giao tận nơi) hoặc PICKUP (nhận tại cửa hàng)" },
        province: { type: "STRING", description: "Tỉnh thành nhận hàng" },
        promoCode: { type: "STRING" },
      },
      required: ["items"],
    },
    schema: z.object({ items: z.array(lineSchema).max(10).catch([]), method: str(10).optional(), province: str(100).optional(), promoCode: str(40).optional() }),
    run: async ({ items, method, province, promoCode }) => {
      const lines = items.map((x) => ({ sku: x.sku.toUpperCase(), qty: x.qty }));
      if (!lines.length) return { error: "Chưa có sản phẩm để tính." };
      try {
        const q = await priceCart({ items: lines, method: method === "PICKUP" ? "PICKUP" : "SHIP", province: province ?? "", promoCode: promoCode?.toUpperCase() || null });
        return { sanPham: q.items.map(({ name, price, qty, lineTotal }) => ({ name, price, qty, lineTotal })), tamTinh: q.subtotal, giamGia: q.discount, phiShip: q.fee, tong: q.total, ...(q.depositDue ? { tienCoc: q.depositDue } : {}) };
      } catch (err) {
        if (err instanceof ApiError) return { error: err.message }; // mã hết hạn, hết hàng…
        throw err;
      }
    },
  },
  {
    tool: "CartTool",
    name: "san_pham_yeu_thich",
    description: "Danh sách yêu thích của chính khách đang đăng nhập.",
    run: async (_args, ctx) => {
      if (!ctx.customer) return { daDangNhap: false };
      const items = await publicBySkus([...ctx.customer.wishlist].reverse().slice(0, 10));
      for (const p of items) ctx.found.set(p.sku, p);
      return { daDangNhap: true, items: items.map((p) => ({ sku: p.sku, name: p.name, price: p.price, available: p.available })) };
    },
  },
  {
    tool: "OrderTool",
    name: "don_hang_cua_toi",
    description: "Các đơn hàng gần nhất của chính khách đang chat: trạng thái, thanh toán, sản phẩm (kể cả hàng order / đặt trước), mã vận đơn.",
    run: async (_args, ctx) => {
      ctx.state.usedOrders = true; // câu trả lời về đơn hàng không lưu vào nhật ký hội thoại
      const orders = await ownOrders(ctx);
      if (!orders.length) return { daDangNhap: Boolean(ctx.customer), donHang: [] };
      const skus = orders.flatMap((o) => o.items.map((i) => i.sku));
      const products = new Map((await Product.find({ sku: { $in: skus } }).select("sku isPreorder releaseDate").lean()).map((p) => [p.sku, p]));
      return {
        daDangNhap: Boolean(ctx.customer),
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
  },
  {
    tool: "PaymentTool",
    name: "thanh_toan_don_hang",
    description: "Tình trạng thanh toán các đơn của chính khách (phương thức, đã trả, còn phải trả, tiền cọc, có thể thanh toán lại VNPay không) và các phương thức thanh toán shop nhận. Chỉ tra cứu, không thanh toán.",
    parameters: { type: "OBJECT", properties: { maDon: { type: "STRING", description: "Mã đơn WEB…, bỏ trống = các đơn gần nhất" } } },
    schema: z.object({ maDon: str(20).optional() }),
    run: async ({ maDon }, ctx) => {
      ctx.state.usedOrders = true;
      const own = await ownOrders(ctx);
      const pick = maDon ? own.filter((o) => o.code === maDon.toUpperCase()) : own;
      const docs = pick.length ? await Order.find({ code: { $in: pick.map((o) => o.code) } }) : [];
      const donHang = [];
      for (const o of docs.sort((a, b) => b.createdAt - a.createdAt)) {
        const { received, refunded } = await moneyOf(o);
        const cancelled = o.ship === "CANCELLED";
        donHang.push({
          maDon: o.code,
          phuongThuc: METHOD[o.payment] ?? o.payment,
          thanhToan: PAY_LABEL[o.paid],
          trangThai: SHIP_LABEL[o.ship],
          tongTien: o.total,
          daTra: received,
          ...(refunded ? { daHoan: refunded } : {}),
          conPhaiTra: cancelled || o.paid === "REFUNDED" ? 0 : Math.max(0, o.total - received),
          ...(o.depositDue ? { tienCoc: o.depositDue } : {}),
          ...(o.payment === "VNPAY" && o.paid === "UNPAID" && !cancelled ? { coTheThanhToanLaiVNPay: true } : {}),
          ...(o.payment === "VIETQR" && o.paid !== "PAID" && !cancelled ? { huongDan: `Chuyển khoản ghi nội dung ${o.code}` } : {}),
        });
      }
      return {
        daDangNhap: Boolean(ctx.customer),
        ...(maDon && !pick.length ? { khongThayDon: maDon } : {}),
        donHang,
        phuongThucShopNhan: paymentMethods(),
      };
    },
  },
];

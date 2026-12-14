// Hóa đơn in được (API.md §7.4: GET /admin/orders/:code/invoice → text/html).
import { Order } from "./order.model.js";
import { Store } from "../stores/store.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { vnd, fmtDateVN } from "../../utils/format.js";
import { SHIP_LABEL, PAY_LABEL } from "../../constants/enums.js";
// Escape HTML: tên, địa chỉ, ghi chú do khách nhập nên không được chèn thẳng vào trang
import { escapeHtml as esc } from "../../utils/html.js";

const METHOD = { SHIP: "Ship tận nơi", PICKUP: "Nhận tại cửa hàng" };
const PAYMENT = { VIETQR: "Chuyển khoản VietQR", VNPAY: "Thanh toán qua VNPay", COD: "Thanh toán khi nhận hàng (COD)" };

export async function invoiceHtml(code) {
  const o = await Order.findOne({ code });
  if (!o) throw new ApiError("NOT_FOUND", "Không tìm thấy đơn hàng.");
  const store = o.storeId ? await Store.findById(o.storeId).lean() : null;
  const money = (n) => `${vnd(n)}₫`;
  const rows = o.items
    .map((x) => `<tr><td>${esc(x.name)}<br><small>${esc(x.sku)}</small></td><td class="r">${money(x.price)}</td><td class="c">${x.qty}</td><td class="r">${money(x.price * x.qty)}</td></tr>`)
    .join("");
  const where = o.method === "SHIP" ? esc([o.address, o.province].filter(Boolean).join(", ")) : `${METHOD.PICKUP}${store ? `: ${esc(store.name)} – ${esc(store.address)}` : ""}`;

  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><title>Hóa đơn ${esc(o.code)}</title>
<style>
  body{font:14px/1.5 system-ui,sans-serif;color:#1a1a1a;padding:32px;max-width:760px;margin:auto}
  h1{color:#e30613;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin:16px 0}
  td,th{border-bottom:1px solid #e5e7eb;padding:8px;text-align:left;vertical-align:top}.r{text-align:right}.c{text-align:center}
  .meta{display:grid;grid-template-columns:1fr 1fr;gap:4px 24px}.tot{margin-left:auto;width:300px}.tot div{display:flex;justify-content:space-between;padding:2px 0}
  .big{font-size:18px;font-weight:700;border-top:1px solid #1a1a1a;margin-top:4px;padding-top:6px}small{color:#6b7280}
  @media print{body{padding:0}}
</style></head><body>
<h1>LBX HOBBY</h1><small>Gundam &amp; Figure Store · Hotline 0326186094 · cskh@lbxhobby.vn</small>
<h2>Hóa đơn ${esc(o.code)}</h2>
<div class="meta">
  <div><b>Ngày đặt:</b> ${fmtDateVN(o.createdAt)}</div><div><b>Thanh toán:</b> ${PAYMENT[o.payment]} · ${PAY_LABEL[o.paid]}</div>
  <div><b>Khách hàng:</b> ${esc(o.customer.name)}</div><div><b>Vận chuyển:</b> ${METHOD[o.method]} · ${SHIP_LABEL[o.ship]}</div>
  <div><b>SĐT:</b> ${esc(o.customer.phone)}</div><div><b>Email:</b> ${esc(o.customer.email)}</div>
  <div style="grid-column:1/-1"><b>Giao nhận:</b> ${where}</div>
  ${o.track ? `<div style="grid-column:1/-1"><b>Mã vận đơn:</b> ${esc(o.carrier)} ${esc(o.track)}</div>` : ""}
  ${o.note ? `<div style="grid-column:1/-1"><b>Ghi chú:</b> ${esc(o.note)}</div>` : ""}
</div>
<table><tr><th>Sản phẩm</th><th class="r">Đơn giá</th><th class="c">SL</th><th class="r">Thành tiền</th></tr>${rows}</table>
<div class="tot">
  <div><span>Tạm tính</span><span>${money(o.subtotal)}</span></div>
  <div><span>Khuyến mãi${o.promoCode ? ` (${esc(o.promoCode)})` : ""}</span><span>−${money(o.discount)}</span></div>
  <div><span>Phí vận chuyển</span><span>${money(o.fee)}</span></div>
  <div class="big"><span>Tổng cộng</span><span>${money(o.total)}</span></div>
  ${o.depositDue != null ? `<div><span>Đặt cọc trước</span><span>${money(o.depositDue)}</span></div><div><span>Còn lại khi nhận hàng</span><span>${money(o.total - o.depositDue)}</span></div>` : ""}
</div>
<p><small>Cảm ơn quý khách đã mua sắm tại LBX HOBBY.</small></p>
</body></html>`;
}

// Email xác nhận đặt hàng (API.md §8.22): COD ngay khi tạo đơn, VNPay khi thanh toán thành công.
// Mỗi đơn gửi tối đa 1 lần (confirmMailAt), gửi nền sau khi đã lưu đơn; gửi lỗi chỉ ghi log, không làm hỏng đơn / IPN.
import { Order } from "./order.model.js";
import { Store } from "../stores/store.model.js";
import { sendMail } from "../../config/mailer.js";
import { env } from "../../config/env.js";
import { vnd, fmtDateVN } from "../../utils/format.js";
import { escapeHtml } from "../../utils/html.js";
import { PAY_LABEL } from "../../constants/enums.js";

const METHOD = { VIETQR: "Chuyển khoản VietQR", VNPAY: "VNPay", COD: "Thanh toán khi nhận hàng (COD)" };
const money = (n) => `${vnd(n)}₫`;

/** Nội dung chung của 2 email: các dòng hàng, tiền, thanh toán, giao nhận. */
async function summary(order) {
  const store = order.method === "PICKUP" && order.storeId ? await Store.findById(order.storeId).select("name address") : null;
  const delivery =
    order.method === "PICKUP"
      ? `Nhận tại cửa hàng: ${store ? `${store.name} · ${store.address}` : "—"}`
      : `Giao tới: ${[order.address, order.province].filter(Boolean).join(", ")}`;
  const received = order.paid === "PAID" ? order.total : order.paid === "DEPOSITED" ? order.dueNow() : 0;
  const payment = [
    `${METHOD[order.payment] ?? order.payment} · ${PAY_LABEL[order.paid] ?? order.paid}`,
    ...(received ? [`Đã thanh toán ${money(received)}`] : []),
    ...(order.paid === "DEPOSITED" ? [`Còn lại ${money(order.total - received)} khi nhận hàng`] : []),
    ...(order.payment === "COD" && order.paid === "UNPAID" ? [`Thanh toán ${money(order.total)} khi nhận hàng`] : []),
  ];
  const totals = [
    ["Tạm tính", money(order.subtotal ?? order.items.reduce((s, x) => s + x.price * x.qty, 0))],
    ...(order.discount ? [[`Khuyến mãi${order.promoCode ? ` (${order.promoCode})` : ""}`, `−${money(order.discount)}`]] : []),
    ["Phí vận chuyển", money(order.fee ?? 0)],
    ["Tổng cộng", money(order.total)],
  ];
  return { delivery, payment, totals };
}

function itemsText(order) {
  return order.items.map((x) => `- ${x.name} (${x.sku}) × ${x.qty}: ${money(x.price * x.qty)}${x.deposit ? ` · đặt trước, cọc ${money(x.deposit * x.qty)}` : ""}`).join("\n");
}

function itemsHtml(order) {
  const rows = order.items
    .map(
      (x) =>
        `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee">${escapeHtml(x.name)}<br><small style="color:#777">${escapeHtml(x.sku)}${x.deposit ? ` · đặt trước, cọc ${money(x.deposit * x.qty)}` : ""}</small></td>` +
        `<td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:center">${x.qty}</td>` +
        `<td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${money(x.price * x.qty)}</td></tr>`,
    )
    .join("");
  return `<table style="border-collapse:collapse;width:100%;font-size:14px"><thead><tr style="background:#f5f5f5"><th style="padding:6px 8px;text-align:left">Sản phẩm</th><th style="padding:6px 8px">SL</th><th style="padding:6px 8px;text-align:right">Thành tiền</th></tr></thead><tbody>${rows}</tbody></table>`;
}

const totalsHtml = (totals) =>
  `<table style="margin-left:auto;font-size:14px">${totals.map(([k, v], i) => `<tr><td style="padding:2px 12px;color:#555">${k}</td><td style="padding:2px 0;text-align:right${i === totals.length - 1 ? ";font-weight:bold" : ""}">${v}</td></tr>`).join("")}</table>`;

const wrap = (body) => `<div style="font-family:Arial,Helvetica,sans-serif;color:#222;max-width:640px">${body}<p style="color:#999;font-size:12px;margin-top:24px">LBX HOBBY · Email tự động, vui lòng không trả lời.</p></div>`;

async function buildMails(order) {
  const { delivery, payment, totals } = await summary(order);
  const when = fmtDateVN(order.createdAt ?? new Date());
  const c = order.customer;

  const customerText = [
    `Chào ${c.name},`,
    `LBX HOBBY đã nhận đơn hàng ${order.code} của bạn (${when}).`,
    "",
    itemsText(order),
    "",
    ...totals.map(([k, v]) => `${k}: ${v}`),
    "",
    `Thanh toán: ${payment.join(" · ")}`,
    delivery,
    "",
    "Shop sẽ liên hệ xác nhận và giao hàng sớm nhất. Cảm ơn bạn đã mua sắm tại LBX HOBBY!",
  ].join("\n");
  const customerHtml = wrap(
    `<h2 style="margin:0 0 8px">Đặt hàng thành công #${escapeHtml(order.code)}</h2>` +
      `<p>Chào ${escapeHtml(c.name)}, LBX HOBBY đã nhận đơn hàng của bạn lúc ${when}.</p>` +
      itemsHtml(order) +
      totalsHtml(totals) +
      `<p><b>Thanh toán:</b> ${payment.map(escapeHtml).join("<br>")}</p>` +
      `<p><b>${order.method === "PICKUP" ? "Nhận hàng" : "Giao hàng"}:</b> ${escapeHtml(delivery)}</p>` +
      "<p>Shop sẽ liên hệ xác nhận và giao hàng sớm nhất. Cảm ơn bạn đã mua sắm tại LBX HOBBY!</p>",
  );

  const shopText = [
    `Đơn hàng mới ${order.code} (${when})`,
    `Khách: ${c.name} · ${c.phone} · ${c.email}`,
    delivery,
    `Thanh toán: ${payment.join(" · ")}`,
    ...(order.note ? [`Ghi chú: ${order.note}`] : []),
    "",
    itemsText(order),
    "",
    ...totals.map(([k, v]) => `${k}: ${v}`),
  ].join("\n");
  const shopHtml = wrap(
    `<h2 style="margin:0 0 8px">Đơn hàng mới #${escapeHtml(order.code)}</h2>` +
      `<p>${when}<br><b>Khách:</b> ${escapeHtml(c.name)} · ${escapeHtml(c.phone)} · ${escapeHtml(c.email)}<br><b>${order.method === "PICKUP" ? "Nhận hàng" : "Giao hàng"}:</b> ${escapeHtml(delivery)}<br><b>Thanh toán:</b> ${payment.map(escapeHtml).join(" · ")}${order.note ? `<br><b>Ghi chú:</b> ${escapeHtml(order.note)}` : ""}</p>` +
      itemsHtml(order) +
      totalsHtml(totals),
  );

  return {
    customer: { to: c.email, subject: `[LBX HOBBY] Đặt hàng thành công #${order.code}`, text: customerText, html: customerHtml },
    shop: { subject: `[LBX HOBBY] Đơn hàng mới #${order.code} · ${money(order.total)}`, text: shopText, html: shopHtml },
  };
}

/** Email shop nhận thông báo: SHOP_EMAIL, không có thì tài khoản SMTP (gmail của shop). */
export const shopEmail = () => env.SHOP_EMAIL || (env.SMTP_USER.includes("@") ? env.SMTP_USER : "");

/**
 * Gửi email xác nhận cho khách + báo shop, tối đa 1 lần mỗi đơn. Không bao giờ ném lỗi.
 * @returns {Promise<boolean>} true nếu lần gọi này là lần gửi (đơn chưa từng gửi)
 */
export async function sendOrderConfirmation(code) {
  try {
    // Đánh dấu trước khi gửi: IPN và trang trả về VNPay đến cùng lúc chỉ một bên gửi
    const order = await Order.findOneAndUpdate({ code, confirmMailAt: null }, { $set: { confirmMailAt: new Date() } }, { returnDocument: "after" });
    if (!order) return false;
    const mails = await buildMails(order);
    const to = shopEmail();
    const jobs = [sendMail(mails.customer), ...(to ? [sendMail({ ...mails.shop, to })] : [])];
    const results = await Promise.allSettled(jobs);
    for (const r of results) if (r.status === "rejected") console.warn(`⚠️  Không gửi được email xác nhận đơn ${code}:`, r.reason?.message);
    return true;
  } catch (err) {
    console.warn(`⚠️  Lỗi khi gửi email xác nhận đơn ${code}:`, err.message);
    return false;
  }
}

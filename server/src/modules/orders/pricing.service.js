// Tính tiền giỏ hàng, dùng chung cho POST /checkout/quote và POST /orders (API.md §6.5, §8.3–8.5).
import { Product, currentPrice, depositOf, PREORDER_MAX_QTY } from "../products/product.model.js";
import { heldBySku } from "../inventory/inventory.service.js";
import { evaluatePromo } from "../promos/promo.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { foldText } from "../../utils/slugify.js";
import { opts } from "../../utils/transaction.js";
import { env } from "../../config/env.js";

const INNER = ["ha noi", "ho chi minh"];

/** §8.4: PICKUP 0đ, Hà Nội / TP HCM phí nội thành, tỉnh khác phí ngoại thành. */
export function shippingFee(method, province) {
  if (method === "PICKUP") return 0;
  const p = foldText(province ?? "");
  return INNER.some((x) => p.includes(x)) ? env.SHIPPING_FEE_INNER : env.SHIPPING_FEE_OUTER;
}

/** Gộp các dòng trùng sku, giữ thứ tự xuất hiện. Giá khách thấy lấy theo dòng đầu tiên. */
function mergeLines(items) {
  const m = new Map();
  for (const x of items) {
    const cur = m.get(x.sku);
    if (cur) cur.qty += x.qty;
    else m.set(x.sku, { ...x });
  }
  return [...m.values()];
}

/**
 * @param {{ items: {sku, qty, price?}[], method, province, promoCode? }} input
 * @param {{ session?, checkPrices?: boolean }} options checkPrices: so giá khách thấy với giá hiện tại (khi đặt đơn)
 */
export async function priceCart(input, { session = null, checkPrices = false } = {}) {
  const lines = mergeLines(input.items);
  const skus = lines.map((l) => l.sku);
  // Chạy lần lượt: MongoDB không cho truy vấn song song trong cùng một transaction (đặt hàng lỗi 500 trên Atlas).
  const products = await Product.find({ sku: { $in: skus }, status: "ACTIVE" }, null, opts(session));
  const held = await heldBySku(skus, session);
  const bySku = new Map(products.map((p) => [p.sku, p]));

  const outOfStock = [];
  const priceChanged = [];
  const items = lines.map((l) => {
    const p = bySku.get(l.sku);
    const price = p ? currentPrice(p) : 0; // tính cả flash sale đang chạy
    const deposit = p ? depositOf(p, price) : 0;
    // Hàng đặt trước chưa về kho nên không kiểm tra tồn (API.md §8.17)
    const available = deposit ? PREORDER_MAX_QTY : p ? Math.max(0, p.stock - (held.get(l.sku) ?? 0)) : 0;
    if (l.qty > available) outOfStock.push({ sku: l.sku, available });
    if (p && checkPrices && l.price != null && l.price !== price) priceChanged.push({ sku: l.sku, price });
    return { sku: l.sku, name: p?.name ?? l.sku, price, qty: l.qty, available, lineTotal: price * l.qty, ...(deposit ? { deposit } : {}) };
  });

  // Báo giá đổi trước để UI làm mới giá, rồi mới tới hết hàng.
  if (priceChanged.length) throw new ApiError("PRICE_CHANGED", undefined, { items: priceChanged });
  if (outOfStock.length) throw new ApiError("OUT_OF_STOCK", undefined, { items: outOfStock });

  const subtotal = items.reduce((s, x) => s + x.lineTotal, 0);
  const shipFee = shippingFee(input.method, input.province);

  let promo = null;
  let discount = 0;
  let freeShip = false;
  if (input.promoCode) {
    const r = await evaluatePromo(input.promoCode, subtotal, session);
    ({ discount, freeShip } = r);
    promo = { code: r.promo.code, type: r.promo.type, discount, freeShip };
  }

  const fee = freeShip ? 0 : shipFee;
  const total = Math.max(0, subtotal - discount) + fee;
  const out = { items, subtotal, promo, discount, shipFee, fee, total };
  const depositSum = items.reduce((s, x) => s + (x.deposit ?? 0) * x.qty, 0);
  if (depositSum) {
    // Trả sau = phần chưa cọc của hàng đặt trước; hàng có sẵn và phí ship trả ngay cùng tiền cọc
    const remaining = items.reduce((s, x) => s + (x.deposit ? (x.price - x.deposit) * x.qty : 0), 0);
    out.depositDue = Math.max(total - remaining, Math.min(total, depositSum));
  }
  return out;
}

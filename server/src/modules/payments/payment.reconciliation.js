// Payment Reconciliation: kéo giao dịch tiền vào từ SePay API v2 để bắt giao dịch webhook bị lỡ (server tắt, hết lần gửi lại).
// Tài liệu: https://developer.sepay.vn/vi/sepay-api/v2/giao-dich/danh-sach , /vi/sepay-webhooks/doi-soat-giao-dich
//
// - `id` của API v2 là UUID, KHÔNG phải `id` số của webhook → không dedupe theo id giữa hai kênh. Mỗi dòng API được lưu một lần (apiId unique);
//   dòng đã có webhook xử lý (cùng số tiền + thời điểm + mã tham chiếu) chỉ được gắn apiId, không thanh toán lại.
// - Dòng mới đi qua ĐÚNG handleSepayTransaction của webhook (cùng điều kiện đúng mã / đúng số tiền / chưa trả), chỉ khác source.
// - Mã đơn lấy từ trường `code` mà SePay trích sẵn, không tự đọc từ nội dung chuyển khoản.
import { PaymentEvent, PaymentSync } from "./payment.model.js";
import { handleSepayTransaction, vnDate } from "./payment.webhook.js";
import { Order } from "../orders/order.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { env } from "../../config/env.js";

const KEY = "sepay-transactions";
const FIRST_RUN_LOOKBACK_MS = 2 * 24 * 3600 * 1000;
const PAGE = 100;
const MAX_PAGES = 50;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let running = false;

export const reconciliationEnabled = () => Boolean(env.SEPAY_API_TOKEN);

/** "YYYY-MM-DD HH:mm:ss" giờ Việt Nam: định dạng transaction_date_from của SePay. */
const vnStamp = (d) => new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");

/** GET {base}/transactions. Token chỉ nằm ở header; lỗi không kèm body / token. 3 req/giây → tự lùi 1 lần khi 429. */
async function fetchPage(params, fetchImpl) {
  const url = `${env.SEPAY_API_BASE.replace(/\/$/, "")}/transactions?${new URLSearchParams(params)}`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${env.SEPAY_API_TOKEN}`, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (res.status === 429 && attempt === 0) {
      await sleep(1100);
      continue;
    }
    if (!res.ok) throw new Error(`SePay API trả HTTP ${res.status}`);
    const body = await res.json();
    return { rows: Array.isArray(body.data) ? body.data : [], hasMore: Boolean(body.meta?.pagination?.has_more) };
  }
}

/** Dòng API → payload cùng dạng webhook. */
const toPayload = (r) => ({
  id: `api:${r.id}`,
  gateway: r.bank_brand_name || undefined,
  transactionDate: r.transaction_date || undefined,
  accountNumber: r.account_number || undefined,
  subAccount: r.va || undefined,
  code: r.code || undefined,
  content: r.transaction_content,
  transferType: r.transfer_type,
  transferAmount: Number(r.amount_in) || 0,
  referenceCode: r.reference_number || undefined,
});

/** @returns {Promise<"matched"|"ignored"|"known">} */
async function processRow(r) {
  if (r.transfer_type !== "in" || !(Number(r.amount_in) > 0)) return "known"; // tiền ra: không phải thanh toán
  if (await PaymentEvent.exists({ apiId: r.id })) return "known";
  const p = toPayload(r);
  // Webhook đã xử lý cùng khoản này? (id hai kênh khác nhau → so số tiền + thời điểm + mã tham chiếu)
  const at = vnDate(p.transactionDate);
  if (at) {
    const twin = await PaymentEvent.findOneAndUpdate(
      { source: "webhook", apiId: { $exists: false }, transferType: "in", amount: p.transferAmount, transactionDate: at, ...(p.referenceCode && { referenceCode: p.referenceCode }) },
      { $set: { apiId: r.id } },
    );
    if (twin) return "known";
  }
  const res = await handleSepayTransaction(p, r, { source: "reconciliation", apiId: r.id });
  return res.duplicate ? "known" : res.success ? "matched" : "ignored";
}

const empty = () => ({ fetched: 0, matched: 0, ignored: 0, known: 0 });

/**
 * Chạy đối soát định kỳ: đọc hết các trang kể từ con trỏ, cập nhật con trỏ sau mỗi trang đã xử lý xong.
 * Lỗi giữa chừng → ném lỗi, con trỏ giữ ở trang cuối đã xử lý (lần sau chạy tiếp, xử lý idempotent nên không trùng).
 */
export async function reconcile({ fetchImpl = fetch } = {}) {
  if (!reconciliationEnabled()) return { skipped: "Chưa cấu hình SEPAY_API_TOKEN", ...empty() };
  if (running) return { skipped: "Đang có lần đối soát khác chạy", ...empty() };
  running = true;
  const out = empty();
  try {
    const sync = (await PaymentSync.findOne({ key: KEY })) ?? new PaymentSync({ key: KEY });
    const base = { transfer_type: "in", transaction_date_sort: "asc", per_page: String(PAGE) };
    if (sync.sinceId) base.since_id = sync.sinceId;
    else base.transaction_date_from = vnStamp(new Date(Date.now() - FIRST_RUN_LOOKBACK_MS));
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { rows, hasMore } = await fetchPage({ ...base, page: String(page) }, fetchImpl);
      for (const r of rows) {
        out.fetched++;
        out[await processRow(r)]++;
      }
      if (rows.length) sync.sinceId = rows[rows.length - 1].id;
      sync.lastRunAt = new Date();
      sync.lastResult = { ...out };
      await sync.save();
      if (!hasMore) break;
      await sleep(400); // dưới 3 req/giây
    }
    return out;
  } finally {
    running = false;
  }
}

/** Một đơn theo yêu cầu (khách báo đã chuyển, admin bấm "Đối soát"): q = mã đơn, giữ đúng dòng có code = mã đơn. */
export async function reconcileOrder(code, { fetchImpl = fetch } = {}) {
  if (!reconciliationEnabled()) throw new ApiError("PAYMENT_RECONCILE_OFF");
  const order = await Order.findOne({ code }).select("createdAt");
  if (!order) throw new ApiError("NOT_FOUND", "Không tìm thấy đơn hàng.");
  const out = empty();
  const { rows } = await fetchPage(
    { q: code, transfer_type: "in", transaction_date_sort: "asc", per_page: String(PAGE), transaction_date_from: vnStamp(new Date(order.createdAt.getTime() - 5 * 60_000)) },
    fetchImpl,
  );
  for (const r of rows.filter((x) => x.code?.toUpperCase() === code)) {
    out.fetched++;
    out[await processRow(r)]++;
  }
  return out;
}

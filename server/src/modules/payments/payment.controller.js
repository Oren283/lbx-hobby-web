// Payment Controller: webhook SePay + tra cứu / đối soát cho admin.
import * as service from "./payment.service.js";
import { verifySepaySignature, sepayPayload, handleSepayTransaction } from "./payment.webhook.js";
import { reconcile, reconcileOrder, reconciliationEnabled } from "./payment.reconciliation.js";
import { ok, paged } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { env } from "../../config/env.js";
import { vnd } from "../../utils/format.js";

const T = "Thanh toán";

/**
 * POST /webhooks/sepay. Trả lời theo "Dùng để xác thực thanh toán" của SePay:
 * 200 { success: true } chỉ khi CHÍNH giao dịch này thanh toán một đơn (đúng mã, đúng số tiền, đơn còn chờ);
 * không khớp → 200 { success: false } (Thất bại, không gửi lại);
 * chữ ký sai → 401; lỗi lưu (DB) → 5xx để SePay gửi lại.
 */
export async function sepayWebhook(req, res) {
  // Xác thực chữ ký trên raw body TRƯỚC khi tin bất kỳ dữ liệu nào
  if (!verifySepaySignature(req.rawBody, req.get("x-sepay-signature"), req.get("x-sepay-timestamp"))) {
    return res.status(401).json({ success: false, message: "Chữ ký không hợp lệ." });
  }
  const parsed = sepayPayload.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Payload không hợp lệ." });

  const r = await handleSepayTransaction(parsed.data, req.body);
  // Log chỉ có định danh: không ghi nội dung chuyển khoản, tên, số tài khoản
  if (!env.isTest) console.log(`[sepay] #${r.event.transactionId} ${r.event.orderCode ?? "-"} ${r.event.amount}₫ → ${r.event.result}${r.duplicate ? " (trùng)" : ""}`);
  if (r.success && !r.duplicate) await audit(req, "Nhận chuyển khoản", T, `${r.order.code}: SePay nhận ${vnd(r.event.amount)}₫, đơn đã thanh toán`, { by: "Webhook" });
  res.json({ success: r.success });
}

/* ───── Admin ───── */

export async function list(req, res) {
  const { items, total, counts } = await service.listEvents(req.query);
  paged(res, items, { ...req.query, total }, { counts, reconciliation: reconciliationEnabled() });
}

export async function get(req, res) {
  // Payload gốc chứa nội dung chuyển khoản / tên người gửi: chỉ chủ shop và quản lý xem
  ok(res, await service.getEvent(req.params.transactionId, { withRaw: ["owner", "manager"].includes(req.staff.role) }));
}

export async function runReconcile(req, res) {
  if (!reconciliationEnabled()) throw new ApiError("PAYMENT_RECONCILE_OFF");
  const { code } = req.body;
  const result = code ? await reconcileOrder(code) : await reconcile();
  await audit(req, "Đối soát thanh toán", T, `${code ?? "Tất cả"}: ${result.fetched} giao dịch, ${result.matched} khớp, ${result.ignored} không khớp`);
  ok(res, result);
}

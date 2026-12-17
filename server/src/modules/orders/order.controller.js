import * as service from "./order.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { ok, created, paged } from "../../utils/response.js";
import { audit } from "../audit/audit.service.js";
import { SHIP_LABEL, PAY_LABEL } from "../../constants/enums.js";
import { webhookBody } from "./order.validation.js";
import { logWebhook } from "../payments/payment.service.js";
import { codeFromTxnRef } from "./vnpay.js";

/** Kết quả xử lý VNPay → kết quả trong lịch sử IPN (API.md §2.18). */
const VNPAY_LOG = { INVALID: "INVALID", NOT_FOUND: "NOT_FOUND", AMOUNT_MISMATCH: "MISMATCH", FAILED: "FAILED", PAID: "PAID", ALREADY_PAID: "DUPLICATE" };
const vnpayLog = (req, channel, r, extra = {}) =>
  logWebhook({
    provider: "vnpay",
    channel,
    transactionId: req.query.vnp_TransactionNo,
    orderCode: r?.order?.code ?? codeFromTxnRef(req.query.vnp_TxnRef),
    amount: Number(req.query.vnp_Amount) / 100 || undefined,
    signatureOk: r ? r.status !== "INVALID" : false,
    result: r ? VNPAY_LOG[r.status] : "ERROR",
    message: r?.message ?? (r?.status === "AMOUNT_MISMATCH" ? "Số tiền không khớp với đơn" : r?.status ?? ""),
    payload: req.query,
    ip: req.ip,
    ...extra,
  });

const T = "Đơn hàng";

/* ───── Checkout / storefront ───── */

export async function quote(req, res) {
  ok(res, await service.quote(req.body));
}

export async function create(req, res) {
  created(res, await service.createOrder(req.body, req.customer, req.ip));
}

export async function view(req, res) {
  ok(res, await service.findForViewer(req.params.code, req.query.key, req.customer));
}

/** POST /orders/lookup: khách vãng lai tra cứu đơn bằng mã đơn + SĐT / email */
export async function lookup(req, res) {
  ok(res, await service.lookup(req.body.code, req.body.contact));
}

/** POST /orders/:code/vnpay */
export async function vnpayPayUrl(req, res) {
  ok(res, await service.vnpayPayUrl(req.params.code, req.query.key, req.customer, req.ip));
}

/** GET /orders/vnpay-return: trang storefront chuyển nguyên query VNPay trả về để server kiểm tra chữ ký. */
export async function vnpayReturn(req, res) {
  const r = await service.applyVnpay(req.query, { source: "RETURN" });
  await vnpayLog(req, "RETURN", r);
  if (r.status === "INVALID") throw new ApiError("BAD_REQUEST", "Dữ liệu VNPay không hợp lệ.");
  if (r.status === "NOT_FOUND") throw new ApiError("NOT_FOUND", "Không tìm thấy đơn hàng.");
  if (r.newlyPaid) await audit(req, "Cập nhật thanh toán", T, `${r.order.code}: VNPay nhận ${req.query.vnp_Amount / 100}₫`, { by: "VNPay" });
  const paid = r.status === "PAID" || r.status === "ALREADY_PAID";
  ok(res, {
    code: r.order.code,
    paid,
    message: paid ? "Thanh toán VNPay thành công." : r.status === "AMOUNT_MISMATCH" ? "Số tiền thanh toán không khớp với đơn hàng." : r.message,
  });
}

/* ───── /me/orders ───── */

export async function listMine(req, res) {
  const { items, total } = await service.listMine(req.customer, req.query);
  paged(res, items, { ...req.query, total });
}

export async function getMine(req, res) {
  ok(res, await service.getMine(req.customer, req.params.code));
}

export async function cancelMine(req, res) {
  ok(res, await service.cancelByCustomer(req.customer, req.params.code, req.body.reason));
}

/* ───── Admin ───── */

export async function listAdmin(req, res) {
  const { items, total, counts } = await service.listAdmin(req.query);
  paged(res, items, { ...req.query, total }, { counts });
}

export async function exportCsv(req, res) {
  const body = await service.exportCsv(req.query);
  const date = new Date().toISOString().slice(0, 10);
  res.set("Content-Type", "text/csv; charset=utf-8");
  res.set("Content-Disposition", `attachment; filename="don-hang-${date}.csv"`);
  res.send(body);
}

export async function getAdmin(req, res) {
  ok(res, await service.getAdmin(req.params.code));
}

export async function changeStatus(req, res) {
  const { order, from, to } = await service.changeStatus(req.params.code, req.body, req.staff);
  await audit(req, "Cập nhật vận chuyển", T, `${order.code}: ${SHIP_LABEL[from]} → ${SHIP_LABEL[to]}`);
  ok(res, order);
}

export async function setPayment(req, res) {
  const order = await service.setPayment(req.params.code, req.body.paid, req.staff);
  await audit(req, "Cập nhật thanh toán", T, `${order.code}: ${PAY_LABEL[req.body.paid]}`);
  ok(res, order);
}

export async function cancel(req, res) {
  const order = await service.cancelByStaff(req.params.code, req.body.reason, req.staff);
  await audit(req, "Hủy đơn", T, `${order.code}${req.body.reason ? ` · ${req.body.reason}` : ""}`);
  ok(res, order);
}

export async function addNote(req, res) {
  const order = await service.addNote(req.params.code, req.body.note, req.staff);
  await audit(req, "Ghi chú đơn", T, `${order.code}: ${req.body.note}`);
  ok(res, order);
}

/* ───── Webhook ───── */

/** IPN: VNPay gọi server-to-server, chờ đúng định dạng { RspCode, Message } (không bọc envelope). */
const IPN_REPLY = {
  INVALID: ["97", "Invalid signature"],
  NOT_FOUND: ["01", "Order not found"],
  AMOUNT_MISMATCH: ["04", "Invalid amount"],
  ALREADY_PAID: ["02", "Order already confirmed"],
  PAID: ["00", "Confirm Success"],
  FAILED: ["00", "Confirm Success"],
};
export async function vnpayIpn(req, res) {
  try {
    const r = await service.applyVnpay(req.query, { source: "IPN" });
    await vnpayLog(req, "IPN", r);
    if (r.newlyPaid) await audit(req, "Cập nhật thanh toán", T, `${r.order.code}: VNPay nhận ${req.query.vnp_Amount / 100}₫`, { by: "VNPay" });
    const [RspCode, Message] = IPN_REPLY[r.status];
    res.json({ RspCode, Message });
  } catch (err) {
    console.error(`[vnpay ipn] ${req.id ?? ""}`, err);
    await vnpayLog(req, "IPN", null, { message: err.message });
    res.json({ RspCode: "99", Message: "Unknown error" });
  }
}

export async function vietqrWebhook(req, res) {
  // Xác thực chữ ký trên raw body TRƯỚC khi tin bất kỳ dữ liệu nào
  const log = (entry) => logWebhook({ provider: "vietqr", channel: "WEBHOOK", payload: req.body ?? {}, ip: req.ip, transactionId: req.body?.transactionId, amount: Number(req.body?.amount) || undefined, ...entry });
  if (!service.verifySignature(req.rawBody, req.get("x-signature"))) {
    await log({ signatureOk: false, result: "INVALID", message: "Sai chữ ký" });
    throw new ApiError("UNAUTHENTICATED", "Chữ ký không hợp lệ.");
  }
  const parsed = webhookBody.safeParse(req.body);
  if (!parsed.success) await log({ signatureOk: true, result: "INVALID", message: "Dữ liệu không hợp lệ" });
  const body = webhookBody.parse(req.body);

  const r = await service.applyBankTransfer(body);
  await log({
    signatureOk: true,
    orderCode: r.order?.code ?? body.addInfo.toUpperCase().match(/WEB\d+/)?.[0],
    result: r.duplicate ? "DUPLICATE" : r.result === "PAID" ? "PAID" : r.order ? "IGNORED" : "NOT_FOUND",
    message: r.duplicate ? "Giao dịch đã xử lý" : r.reason ?? "Đã ghi nhận",
  });
  if (r.result === "PAID") await audit(req, "Cập nhật thanh toán", T, `${r.order.code}: VietQR nhận ${body.amount}₫`, { by: "Webhook" });
  res.json({ ok: true });
}

import { z } from "zod";
import { PAYMENT_TX_STATUS, PAYMENT_TX_KIND, PAYMENT_TX_METHOD, PAYMENT_TX_SOURCE } from "../../constants/enums.js";
import { paginationSchema } from "../../utils/query.js";
import { WEBHOOK_RESULTS } from "./webhookLog.model.js";

// API.md §7.18
const isoDate = z.iso.date().or(z.iso.datetime());
const csvOf = (values, error) => z.string().optional().refine((s) => !s || s.split(",").every((x) => values.includes(x)), { error });
const orderCode = z.string().trim().toUpperCase().regex(/^WEB\d+$/, { error: "Mã đơn không hợp lệ." });
const amount = z.number().int({ error: "Số tiền phải là số nguyên." }).min(1, { error: "Số tiền phải lớn hơn 0." }).max(10_000_000_000);
const bankRef = z.string().trim().max(100).optional();

export const listQuery = z.object({
  ...paginationSchema,
  q: z.string().trim().max(100).optional(),
  status: csvOf(PAYMENT_TX_STATUS, "status không hợp lệ."),
  kind: csvOf(PAYMENT_TX_KIND, "kind không hợp lệ."),
  method: csvOf(PAYMENT_TX_METHOD, "method không hợp lệ."),
  source: csvOf(PAYMENT_TX_SOURCE, "source không hợp lệ."),
  reconciled: z.enum(["true", "false"]).optional().transform((v) => (v === undefined ? undefined : v === "true")),
  from: isoDate.optional(),
  to: isoDate.optional(),
});

export const codeParams = z.object({ code: orderCode });
export const idParams = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, { error: "Mã giao dịch không hợp lệ." }) });

export const collectBody = z.object({
  method: z.enum(PAYMENT_TX_METHOD, { error: "Vui lòng chọn phương thức." }),
  amount,
  bankRef,
  note: z.string().trim().max(300).optional().default(""),
});

export const refundBody = z.object({
  orderCode,
  amount,
  method: z.enum(PAYMENT_TX_METHOD, { error: "Vui lòng chọn phương thức hoàn." }),
  bankRef,
  reason: z.string().trim().min(1, { error: "Vui lòng nhập lý do hoàn tiền." }).max(200),
});

export const reconcileBody = z.object({ reconciled: z.boolean().optional().default(true), note: z.string().trim().max(300).optional() });

export const reconciliationQuery = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() });

export const webhooksQuery = z.object({
  ...paginationSchema,
  provider: csvOf(["vietqr", "vnpay"], "provider không hợp lệ."),
  result: csvOf(WEBHOOK_RESULTS, "result không hợp lệ."),
  q: z.string().trim().max(100).optional(),
});

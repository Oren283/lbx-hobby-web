"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, PackageOpen, Undo2, X } from "lucide-react";
import { RETURN_LABEL, RETURN_REASON_LABEL, RETURN_TONE, type ReturnRequest } from "@/lib/data";
import type { ReturnStatusInput } from "@/lib/remote";
import { vnd, cx } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, inputCls } from "@/components/ui";

/** Đổi trả của một đơn đã giao (API.md §7.4, §8.23): duyệt / từ chối → nhận hàng trả → hoàn tiền hoặc gửi hàng đổi. */
export function ReturnsCard({ orderCode }: { orderCode: string }) {
  const { returnsCall, user } = useAdmin();
  const [list, setList] = useState<ReturnRequest[] | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});
  const [restock, setRestock] = useState<Record<string, boolean>>({});
  const [refund, setRefund] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await returnsCall((api) => api.forOrder(orderCode));
    if (r.error) setErr(r.error);
    else setList(r.data ?? []);
  }, [orderCode, returnsCall]);
  useEffect(() => {
    load();
  }, [load]);

  if (!list || !user) return err ? <Card title="Đổi trả"><span className="text-sm text-t-bad">{err}</span></Card> : null;
  if (!list.length) return null;
  // Duyệt, từ chối, hoàn tất: owner, manager, sales (§4). Kho chỉ xác nhận đã nhận hàng trả.
  const money = ["owner", "manager", "sales"].includes(user.role);

  const go = async (r: ReturnRequest, body: ReturnStatusInput) => {
    setBusy(true);
    const res = await returnsCall((api) => api.setStatus(r.code, body), ["orders", "notifications"]);
    setBusy(false);
    setErr(res.error ?? "");
    if (!res.error) {
      setNote((n) => ({ ...n, [r.code]: "" }));
      await load();
    }
  };

  return (
    <Card title={`Đổi trả (${list.length})`}>
      {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      {list.map((r) => {
        const value = r.items.reduce((s, x) => s + x.price * x.qty, 0);
        const n = note[r.code] ?? "";
        return (
          <div key={r.code} className="flex flex-col gap-2 border-t border-a-line pt-3 first:border-t-0 first:pt-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{r.code}</span>
              <Badge tone={RETURN_TONE[r.status]}>{RETURN_LABEL[r.status]}</Badge>
              <span className="text-xs text-a-muted">{r.date}</span>
            </div>
            <div className="flex flex-col gap-0.5 text-sm">
              {r.items.map((x) => <span key={x.sku}>{x.name} <span className="text-a-muted">({x.sku}) × {x.qty} · {vnd(x.price * x.qty)}</span></span>)}
              <span className="text-a-muted">Lý do: {RETURN_REASON_LABEL[r.reason]} · Khách muốn: {r.resolution === "REFUND" ? "hoàn tiền" : "đổi sản phẩm mới"}</span>
              {r.note && <span className="text-a-muted">Mô tả: {r.note}</span>}
              {r.refundAmount > 0 && <span>Đã hoàn {vnd(r.refundAmount)}</span>}
            </div>
            {["REQUESTED", "APPROVED", "RECEIVED"].includes(r.status) && (money || r.status === "APPROVED") && (
              <div className="flex flex-col gap-2 rounded-md bg-a-hover p-3">
                <input
                  value={n}
                  onChange={(e) => setNote((m) => ({ ...m, [r.code]: e.target.value }))}
                  maxLength={500}
                  placeholder={r.status === "REQUESTED" ? "Ghi chú cho khách (bắt buộc khi từ chối)…" : "Ghi chú cho khách (không bắt buộc)…"}
                  className={inputCls}
                />
                {r.status === "REQUESTED" && (
                  <div className="flex flex-wrap gap-2">
                    <Btn kind="primary" icon={Check} disabled={busy} onClick={() => go(r, { status: "APPROVED", note: n.trim() || undefined })}>Duyệt</Btn>
                    <Btn kind="danger" icon={X} disabled={busy || !n.trim()} onClick={() => go(r, { status: "REJECTED", note: n.trim() })}>Từ chối</Btn>
                  </div>
                )}
                {r.status === "APPROVED" && (
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={restock[r.code] ?? true} onChange={(e) => setRestock((m) => ({ ...m, [r.code]: e.target.checked }))} />
                      Nhập lại kho (bỏ chọn nếu hàng hỏng)
                    </label>
                    <Btn kind="primary" icon={PackageOpen} disabled={busy} onClick={() => go(r, { status: "RECEIVED", restock: restock[r.code] ?? true, note: n.trim() || undefined })}>Đã nhận hàng trả</Btn>
                  </div>
                )}
                {r.status === "RECEIVED" && (
                  <div className={cx("flex flex-wrap items-end gap-2")}>
                    {r.resolution === "REFUND" && (
                      <Field label={`Số tiền hoàn (tối đa ${vnd(value)})`}>
                        <input
                          type="number"
                          min={1}
                          max={value}
                          value={refund[r.code] ?? String(value)}
                          onChange={(e) => setRefund((m) => ({ ...m, [r.code]: e.target.value }))}
                          className={cx(inputCls, "w-40")}
                        />
                      </Field>
                    )}
                    <Btn
                      kind="primary"
                      icon={Undo2}
                      disabled={busy}
                      onClick={() => go(r, { status: "COMPLETED", note: n.trim() || undefined, ...(r.resolution === "REFUND" ? { refundAmount: Math.round(Number(refund[r.code] ?? value)) } : {}) })}
                    >
                      {r.resolution === "REFUND" ? "Hoàn tiền & hoàn tất" : "Đã gửi hàng đổi"}
                    </Btn>
                  </div>
                )}
              </div>
            )}
            <div className="flex flex-col">
              {[...r.log].reverse().map((l, i) => <span key={i} className="text-xs text-a-muted">{l.t} · {l.by}: {l.msg}</span>)}
            </div>
          </div>
        );
      })}
    </Card>
  );
}

"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { request, type Paged } from "@/lib/api";
import { vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, PageHead, Search, Table, inputCls } from "@/components/ui";

/** GET /admin/payments (API.md §7.4b): giao dịch SePay đã nhận qua webhook hoặc đối soát. */
type Payment = {
  id: string; transactionId: string; source: "webhook" | "reconciliation"; result: "RECEIVED" | "MATCHED" | "IGNORED"; reason?: string;
  orderCode?: string; amount?: number; gateway?: string; accountNumber?: string; referenceCode?: string; transactionDate?: string; createdAt: string;
};
const RESULT: Record<Payment["result"], [string, "ok" | "bad" | "warn"]> = { MATCHED: ["Đã thanh toán đơn", "ok"], IGNORED: ["Không khớp, cần xem", "bad"], RECEIVED: ["Đang xử lý", "warn"] };
const fmt = (s?: string) => (s ? new Date(s).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "—");

export default function PaymentsPage() {
  const { can } = useAdmin();
  const [q, setQ] = useState("");
  const [result, setResult] = useState("");
  const [rows, setRows] = useState<Payment[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [canReconcile, setCanReconcile] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await request<Paged<Payment> & { meta: { counts: Record<string, number>; reconciliation: boolean } }>("/admin/payments", { query: { q: q || undefined, result: result || undefined, limit: 100 }, raw: true });
      setRows(r.data);
      setCounts(r.meta.counts);
      setCanReconcile(r.meta.reconciliation);
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Không tải được giao dịch.");
    }
  }, [q, result]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const reconcile = async () => {
    setBusy(true);
    setNote("");
    try {
      const r = await request<{ fetched: number; matched: number; ignored: number }>("/admin/payments/reconcile", { method: "POST", body: {} });
      setNote(`Đối soát xong: ${r.fetched} giao dịch mới, ${r.matched} khớp đơn, ${r.ignored} không khớp.`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Đối soát thất bại.");
    }
    setBusy(false);
  };

  if (!can("payments")) return null;
  return (
    <>
      <PageHead
        title="Giao dịch chuyển khoản"
        sub="Tiền SePay báo về (webhook) và đối soát. Giao dịch không khớp cần hoàn tiền hoặc xử lý tay"
        right={canReconcile ? <Btn icon={RefreshCw} disabled={busy} onClick={reconcile}>{busy ? "Đang đối soát…" : "Đối soát ngay"}</Btn> : undefined}
      />
      <Card>
        <div className="flex flex-wrap gap-2">
          <Search value={q} onChange={setQ} placeholder="Mã đơn, mã giao dịch, mã tham chiếu" />
          <select value={result} onChange={(e) => setResult(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="">Tất cả kết quả</option>
            <option value="MATCHED">Đã thanh toán đơn ({counts.MATCHED ?? 0})</option>
            <option value="IGNORED">Không khớp ({counts.IGNORED ?? 0})</option>
            <option value="RECEIVED">Đang xử lý ({counts.RECEIVED ?? 0})</option>
          </select>
        </div>
        {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
        {note && <span className="text-sm text-t-ok">{note}</span>}
        {!canReconcile && <span className="text-[13px] text-a-muted">Đối soát chủ động đang tắt (chưa đặt SEPAY_API_TOKEN trong server/.env).</span>}
        <Table
          minWidth={960}
          rows={rows}
          empty="Chưa có giao dịch nào."
          cols={[
            { h: "Nhận lúc", w: "150px", r: (p) => <span className="text-[13px] text-a-muted">{fmt(p.createdAt)}</span> },
            { h: "Đơn", w: "110px", r: (p) => (p.orderCode ? <Link href={`/don-hang/${p.orderCode}`} className="font-medium text-brand">{p.orderCode}</Link> : "—") },
            { h: "Số tiền", w: "120px", r: (p) => (p.amount != null ? vnd(p.amount) : "—") },
            { h: "Kết quả", w: "170px", r: (p) => <Badge tone={RESULT[p.result][1]}>{RESULT[p.result][0]}</Badge> },
            { h: "Nguồn", w: "100px", r: (p) => (p.source === "reconciliation" ? "Đối soát" : "Webhook") },
            { h: "Giao dịch", r: (p) => <span className="text-[13px]">{p.transactionId}{p.referenceCode ? ` · ${p.referenceCode}` : ""}{p.gateway ? ` · ${p.gateway}` : ""}{p.accountNumber ? ` ${p.accountNumber}` : ""}{p.reason ? <><br /><span className="text-t-bad">{p.reason}</span></> : null}</span> },
          ]}
        />
      </Card>
    </>
  );
}

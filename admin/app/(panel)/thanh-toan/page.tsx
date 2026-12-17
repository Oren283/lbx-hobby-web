"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BadgeCheck, ChevronLeft, ChevronRight, HandCoins, Undo2, Wallet } from "lucide-react";
import {
  PAY_TX_STATUS, RECON_ISSUE_LABEL, TX_KIND_LABEL, TX_METHOD_LABEL, TX_SOURCE_LABEL,
  type OrderPayment, type PayTxMethod, type PaymentTx, type Reconciliation, type WebhookLog,
} from "@/lib/data";
import type { PaymentMeta, PaymentQuery } from "@/lib/remote";
import { cx, vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Search, Stat, Table, Tabs, inputCls } from "@/components/ui";

type Tab = "tx" | "refunds" | "webhooks" | "recon";
type StatusTab = "all" | PaymentTx["status"];
const MANUAL_METHODS: PayTxMethod[] = ["CASH", "BANK", "VIETQR", "VNPAY", "COD"];
const ymd = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-end gap-2 text-sm text-a-muted">
      <Btn kind="quiet" icon={ChevronLeft} title="Trang trước" disabled={page <= 1} onClick={() => onChange(page - 1)} />
      <span>Trang {page}/{pages}</span>
      <Btn kind="quiet" icon={ChevronRight} title="Trang sau" disabled={page >= pages} onClick={() => onChange(page + 1)} />
    </div>
  );
}

const Money = ({ v, tone }: { v: number; tone?: "ok" | "bad" }) => <span className={cx("tabular-nums", tone === "ok" && "text-t-ok", tone === "bad" && "text-t-bad")}>{vnd(v)}</span>;

export default function PaymentsPage() {
  const { user, paymentsCall } = useAdmin();
  const managers = user?.role === "owner" || user?.role === "manager";
  const money = managers || user?.role === "sales";

  const [tab, setTab] = useState<Tab>("tx");
  const [note, setNote] = useState("");
  const [loadErr, setLoadErr] = useState("");
  const [tick, setTick] = useState(0);

  /* Giao dịch + hoàn tiền */
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusTab>("all");
  const [method, setMethod] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [txs, setTxs] = useState<PaymentTx[]>([]);
  const [meta, setMeta] = useState<PaymentMeta | null>(null);

  // ?q=WEB123 (từ trang chi tiết đơn) → lọc sẵn
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("q");
    if (v) setQ(v);
  }, []);

  const loadTx = useCallback(async () => {
    const query: PaymentQuery = {
      q: q.trim() || undefined, page, method: method || undefined,
      kind: tab === "refunds" ? "REFUND" : kind || undefined,
      status: status === "all" ? undefined : status,
    };
    const r = await paymentsCall((api) => api.list(query));
    if (r.error || !r.data) return setLoadErr(r.error ?? "");
    setLoadErr("");
    setTxs(r.data.data);
    setMeta(r.data.meta);
  }, [paymentsCall, q, page, method, kind, status, tab]);

  /* Webhook */
  const [wq, setWq] = useState("");
  const [provider, setProvider] = useState("");
  const [wPage, setWPage] = useState(1);
  const [logs, setLogs] = useState<{ data: WebhookLog[]; pages: number; total: number }>({ data: [], pages: 1, total: 0 });
  const [payload, setPayload] = useState<WebhookLog | null>(null);
  const loadLogs = useCallback(async () => {
    const r = await paymentsCall((api) => api.webhooks({ q: wq.trim() || undefined, provider: provider || undefined, page: wPage }));
    if (r.error || !r.data) return setLoadErr(r.error ?? "");
    setLoadErr("");
    setLogs({ data: r.data.data, pages: r.data.meta.totalPages || 1, total: r.data.meta.total });
  }, [paymentsCall, wq, provider, wPage]);

  /* Đối soát */
  const [from, setFrom] = useState(() => ymd(new Date(Date.now() - 29 * 864e5)));
  const [to, setTo] = useState(() => ymd(new Date()));
  const [recon, setRecon] = useState<Reconciliation | null>(null);
  const loadRecon = useCallback(async () => {
    const r = await paymentsCall((api) => api.reconciliation({ from, to }));
    if (r.error || !r.data) return setLoadErr(r.error ?? "");
    setLoadErr("");
    setRecon(r.data);
  }, [paymentsCall, from, to]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (tab === "tx" || tab === "refunds") loadTx();
      else if (tab === "webhooks") loadLogs();
      else if (tab === "recon") loadRecon();
    }, 250);
    return () => clearTimeout(t);
  }, [tab, loadTx, loadLogs, loadRecon, tick]);

  /* Chi tiết thanh toán của 1 đơn: thu tiền, hoàn tiền */
  const [detail, setDetail] = useState<OrderPayment | null>(null);
  const [detailErr, setDetailErr] = useState("");
  const openOrder = async (code: string) => {
    setDetailErr("");
    const r = await paymentsCall((api) => api.order(code));
    if (r.error || !r.data) {
      setLoadErr(r.error ?? "");
      return;
    }
    setDetail(r.data);
  };
  const [collect, setCollect] = useState<{ method: PayTxMethod; amount: string; bankRef: string; note: string } | null>(null);
  const [refund, setRefund] = useState<{ orderCode: string; method: PayTxMethod; amount: string; bankRef: string; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState("");

  const doCollect = async () => {
    if (!detail || !collect) return;
    setBusy(true);
    const r = await paymentsCall((api) => api.collect(detail.orderCode, { method: collect.method, amount: +collect.amount, bankRef: collect.bankRef.trim() || undefined, note: collect.note.trim() || undefined }), ["orders"]);
    setBusy(false);
    setFormErr(r.error ?? "");
    if (r.error || !r.data) return;
    setDetail(r.data.order);
    setCollect(null);
    setNote(`Đã ghi nhận ${r.data.transaction.code} · ${vnd(r.data.transaction.amountReceived)} cho đơn ${detail.orderCode}.`);
    setTick((t) => t + 1);
  };
  const doRefund = async () => {
    if (!refund) return;
    setBusy(true);
    const r = await paymentsCall((api) => api.refund({ orderCode: refund.orderCode.trim().toUpperCase(), amount: +refund.amount, method: refund.method, bankRef: refund.bankRef.trim() || undefined, reason: refund.reason.trim() }), ["orders"]);
    setBusy(false);
    setFormErr(r.error ?? "");
    if (r.error || !r.data) return;
    if (detail?.orderCode === r.data.order.orderCode) setDetail(r.data.order);
    setRefund(null);
    setNote(`Đã hoàn ${vnd(r.data.transaction.amountReceived)} cho đơn ${r.data.order.orderCode} (${r.data.transaction.code}).`);
    setTick((t) => t + 1);
  };
  const reconcile = async (tx: { id: string; reconciled: boolean }) => {
    const r = await paymentsCall((api) => api.reconcile(tx.id, !tx.reconciled), []);
    if (r.error) return setLoadErr(r.error);
    setTick((t) => t + 1);
    if (detail) openOrder(detail.orderCode);
  };

  const openRefund = (o?: OrderPayment) => {
    setFormErr("");
    setRefund({ orderCode: o?.orderCode ?? "", method: o?.payment === "COD" ? "CASH" : "BANK", amount: o ? String(o.received - o.refunded) : "", bankRef: "", reason: "" });
  };

  const tabs: [Tab, string, number?][] = [
    ["tx", "Giao dịch", meta && tab === "tx" ? meta.counts.all : undefined],
    ["refunds", "Hoàn tiền"],
    ["webhooks", "IPN / Webhook"],
    ...(managers ? ([["recon", "Đối soát"]] as [Tab, string][]) : []),
  ];

  const txCols = [
    { h: "Mã GD", w: "100px", r: (t: PaymentTx) => <span className="font-semibold text-a-link">{t.code}</span> },
    { h: "Thời gian", w: "130px", r: (t: PaymentTx) => <span className="text-[13px] text-a-muted">{t.t}</span> },
    { h: "Đơn", w: "90px", r: (t: PaymentTx) => <span className="font-medium">{t.orderCode}</span> },
    { h: "Loại / PT", w: "150px", r: (t: PaymentTx) => <div className="flex flex-col text-[13px]"><span>{TX_KIND_LABEL[t.kind]}</span><span className="text-a-muted">{TX_METHOD_LABEL[t.method]} · {TX_SOURCE_LABEL[t.source]}</span></div> },
    { h: "Mã ngân hàng", w: "150px", r: (t: PaymentTx) => <span className="break-all text-[13px]">{t.bankRef || t.ref || "—"}</span> },
    { h: "Cần thu", w: "110px", align: "right" as const, r: (t: PaymentTx) => <Money v={t.amountDue} /> },
    { h: "Đã nhận", w: "110px", align: "right" as const, r: (t: PaymentTx) => <Money v={t.amountReceived} tone={t.kind === "REFUND" ? "bad" : t.amountReceived > 0 ? "ok" : undefined} /> },
    { h: "Trạng thái", w: "150px", r: (t: PaymentTx) => <div className="flex flex-wrap items-center gap-1"><Badge>{t.status}</Badge>{t.reconciled && <span title={`Đã đối soát bởi ${t.reconciledBy ?? ""}`}><BadgeCheck size={16} className="text-t-ok" /></span>}</div> },
  ];

  return (
    <>
      <PageHead
        title="Thanh toán"
        sub="Giao dịch, hoàn tiền, lịch sử IPN / webhook và đối soát"
        right={money && <Btn icon={Undo2} onClick={() => openRefund()}>Hoàn tiền</Btn>}
      />
      {loadErr && <span role="alert" className="text-sm text-t-bad">{loadErr}</span>}
      {meta && (tab === "tx" || tab === "refunds") && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Đã nhận (theo bộ lọc)" value={vnd(meta.sums.received)} sub={`${meta.counts.SUCCESS} giao dịch thành công`} />
          <Stat label="Đã hoàn" value={vnd(meta.sums.refunded)} sub="Giao dịch hoàn tiền" />
          <Stat label="Đang chờ" value={meta.counts.PENDING} sub="Chờ khách thanh toán" />
          <Stat label="Thất bại / hết hạn" value={meta.counts.FAILED + meta.counts.EXPIRED} sub={`${meta.counts.FAILED} thất bại · ${meta.counts.EXPIRED} hết hạn`} />
        </div>
      )}
      <Card>
        {note && <span className="text-sm text-t-ok">{note}</span>}
        <Tabs<Tab> items={tabs} value={tab} onChange={(t) => { setTab(t); setPage(1); setFormErr(""); }} />

        {(tab === "tx" || tab === "refunds") && (
          <>
            {tab === "tx" && meta && (
              <Tabs<StatusTab>
                items={[["all", "Tất cả", meta.counts.all], ...PAY_TX_STATUS.map((s) => [s, s, meta.counts[{ "Đang chờ": "PENDING", "Thành công": "SUCCESS", "Thất bại": "FAILED", "Hết hạn": "EXPIRED" }[s] as keyof PaymentMeta["counts"]]] as [StatusTab, string, number])]}
                value={status}
                onChange={(s) => { setStatus(s); setPage(1); }}
              />
            )}
            <div className="flex flex-wrap gap-2">
              <Search value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Mã GD, mã đơn, mã ngân hàng" />
              <select value={method} onChange={(e) => { setMethod(e.target.value); setPage(1); }} className={cx(inputCls, "sm:max-w-60")} aria-label="Phương thức">
                <option value="">Mọi phương thức</option>
                {Object.entries(TX_METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              {tab === "tx" && (
                <select value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }} className={cx(inputCls, "sm:max-w-60")} aria-label="Loại giao dịch">
                  <option value="">Mọi loại</option>
                  {Object.entries(TX_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              )}
            </div>
            <Table minWidth={1080} rows={txs} onRow={(t) => openOrder(t.orderCode)} empty={tab === "refunds" ? "Chưa có giao dịch hoàn tiền." : "Không có giao dịch."} cols={txCols} />
            <Pager page={page} pages={meta?.totalPages || 1} onChange={setPage} />
          </>
        )}

        {tab === "webhooks" && (
          <>
            <div className="flex flex-wrap gap-2">
              <Search value={wq} onChange={(v) => { setWq(v); setWPage(1); }} placeholder="Mã đơn hoặc mã giao dịch" />
              <select value={provider} onChange={(e) => { setProvider(e.target.value); setWPage(1); }} className={cx(inputCls, "sm:max-w-60")} aria-label="Cổng thanh toán">
                <option value="">Mọi cổng</option>
                <option value="vietqr">VietQR</option>
                <option value="vnpay">VNPay</option>
              </select>
            </div>
            <Table
              minWidth={980}
              rows={logs.data}
              onRow={setPayload}
              empty="Chưa có lần gọi nào."
              cols={[
                { h: "Thời gian", w: "130px", r: (l) => <span className="text-[13px] text-a-muted">{l.t}</span> },
                { h: "Cổng", w: "130px", r: (l) => <span className="text-[13px]">{{ vietqr: "VietQR", vnpay: "VNPay" }[l.provider] ?? l.provider} · {l.channel}</span> },
                { h: "Đơn", w: "90px", r: (l) => l.orderCode ?? "—" },
                { h: "Mã giao dịch", w: "160px", r: (l) => <span className="break-all text-[13px]">{l.transactionId ?? "—"}</span> },
                { h: "Số tiền", w: "110px", align: "right", r: (l) => (l.amount ? <Money v={l.amount} /> : "—") },
                { h: "Kết quả", w: "140px", r: (l) => <Badge>{l.result}</Badge> },
                { h: "Ghi chú", r: (l) => <span className="line-clamp-2 text-[13px] text-a-muted">{l.message}</span> },
              ]}
            />
            <Pager page={wPage} pages={logs.pages} onChange={setWPage} />
          </>
        )}

        {tab === "recon" && managers && (
          <>
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Từ ngày"><input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></Field>
              <Field label="Đến ngày"><input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={inputCls} /></Field>
            </div>
            {recon && (
              <>
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <Stat label="Tiền vào" value={vnd(recon.totals.received)} sub={`${recon.totals.count} giao dịch thành công`} />
                  <Stat label="Đã hoàn" value={vnd(recon.totals.refunded)} />
                  <Stat label="Thực thu" value={vnd(recon.totals.net)} />
                  <Stat label="Đã đối soát" value={`${recon.totals.reconciled}/${recon.totals.count}`} sub={`${recon.totals.unreconciled} chưa đối soát`} />
                </div>
                <Table
                  minWidth={620}
                  rows={recon.byMethod}
                  empty="Không có giao dịch thành công trong khoảng này."
                  cols={[
                    { h: "Phương thức", r: (m) => <b>{TX_METHOD_LABEL[m.method]}</b> },
                    { h: "Số GD", w: "90px", align: "center", r: (m) => m.count },
                    { h: "Tiền vào", w: "140px", align: "right", r: (m) => <Money v={m.received} tone="ok" /> },
                    { h: "Hoàn", w: "130px", align: "right", r: (m) => <Money v={m.refunded} tone={m.refunded ? "bad" : undefined} /> },
                    { h: "Thực thu", w: "140px", align: "right", r: (m) => <b><Money v={m.net} /></b> },
                  ]}
                />
                <span className="text-sm font-semibold">Điểm lệch cần xử lý ({recon.issues.length})</span>
                <Table
                  minWidth={880}
                  rows={recon.issues}
                  empty="Không có điểm lệch. Mọi giao dịch đã khớp với đơn hàng."
                  onRow={(i) => i.orderCode && openOrder(i.orderCode)}
                  cols={[
                    { h: "Thời gian", w: "130px", r: (i) => <span className="text-[13px] text-a-muted">{i.t}</span> },
                    { h: "Loại", w: "190px", r: (i) => <Badge tone={i.type === "REFUND_DUE" || i.type === "UNMATCHED" ? "warn" : "bad"}>{RECON_ISSUE_LABEL[i.type]}</Badge> },
                    { h: "Đơn / GD", w: "150px", r: (i) => <span className="text-[13px]">{i.orderCode ?? "—"}{i.txCode ? ` · ${i.txCode}` : ""}</span> },
                    { h: "Số tiền", w: "120px", align: "right", r: (i) => <Money v={i.amount} /> },
                    { h: "Chi tiết", r: (i) => <span className="text-[13px] text-a-muted">{i.message}</span> },
                  ]}
                />
              </>
            )}
          </>
        )}

      </Card>

      {/* Chi tiết thanh toán của đơn */}
      <Modal
        open={!!detail}
        title={detail ? `Thanh toán đơn ${detail.orderCode}` : ""}
        onClose={() => { setDetail(null); setCollect(null); }}
        width={860}
        footer={
          detail && (
            <>
              <Btn href={`/don-hang/${detail.orderCode}`}>Mở đơn hàng</Btn>
              {money && detail.ship === "Đã hủy" && (detail.paid === "Đã thanh toán" || detail.paid === "Đã đặt cọc") && <Btn kind="danger" icon={Undo2} onClick={() => openRefund(detail)}>Hoàn tiền</Btn>}
              {money && detail.ship !== "Đã hủy" && (detail.paid === "Chờ thanh toán" || detail.paid === "Đã đặt cọc") && (
                <Btn kind="primary" icon={HandCoins} onClick={() => { setFormErr(""); setCollect({ method: detail.payment === "COD" ? "CASH" : "BANK", amount: String(detail.paid === "Chờ thanh toán" ? detail.dueNow : detail.remaining), bankRef: "", note: "" }); }}>
                  Ghi nhận thanh toán
                </Btn>
              )}
            </>
          )
        }
      >
        {detail && (
          <>
            <div className="flex flex-wrap gap-2"><Badge>{detail.paid}</Badge><Badge>{detail.ship}</Badge><span className="text-sm text-a-muted">{TX_METHOD_LABEL[detail.payment]}</span></div>
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div className="flex flex-col"><span className="text-a-muted">Tổng đơn</span><b>{vnd(detail.total)}</b></div>
              <div className="flex flex-col"><span className="text-a-muted">{detail.depositDue ? "Cọc cần thu" : "Cần thu"}</span><b>{vnd(detail.depositDue ?? detail.total)}</b></div>
              <div className="flex flex-col"><span className="text-a-muted">Đã nhận</span><b className="text-t-ok">{vnd(detail.received)}</b>{detail.refunded > 0 && <span className="text-[13px] text-t-bad">Đã hoàn {vnd(detail.refunded)}</span>}</div>
              <div className="flex flex-col"><span className="text-a-muted">Còn phải thu</span><b className={detail.remaining ? "text-t-warn" : ""}>{vnd(detail.remaining)}</b></div>
            </div>
            <Table
              minWidth={760}
              rows={detail.transactions}
              empty="Chưa có giao dịch."
              cols={[
                ...txCols.filter((c) => c.h !== "Đơn"),
                ...(managers ? [{ h: "", w: "110px", r: (t: PaymentTx) => (t.status === "Thành công" ? <Btn kind="quiet" onClick={() => reconcile(t)}>{t.reconciled ? "Bỏ đối soát" : "Đối soát"}</Btn> : null) }] : []),
              ]}
            />
            {detail.transactions.some((t) => t.reason) && (
              <ul className="list-disc pl-5 text-[13px] text-a-muted">
                {detail.transactions.filter((t) => t.reason).map((t) => <li key={t.id}>{t.code}: {t.reason}</li>)}
              </ul>
            )}
            {collect && (
              <div className="flex flex-col gap-3 rounded-md border border-a-line bg-a-sunk p-3">
                <span className="text-sm font-semibold">Ghi nhận tiền đã nhận ({detail.paid === "Chờ thanh toán" && detail.depositDue ? `cọc tối thiểu ${vnd(detail.dueNow)}` : `cần ${vnd(detail.paid === "Chờ thanh toán" ? detail.dueNow : detail.remaining)}`})</span>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Field label="Phương thức">
                    <select value={collect.method} onChange={(e) => setCollect({ ...collect, method: e.target.value as PayTxMethod })} className={inputCls}>
                      {MANUAL_METHODS.map((m) => <option key={m} value={m}>{TX_METHOD_LABEL[m]}</option>)}
                    </select>
                  </Field>
                  <Field label="Số tiền"><input type="number" min={1} value={collect.amount} onChange={(e) => setCollect({ ...collect, amount: e.target.value })} className={inputCls} /></Field>
                  <Field label="Mã giao dịch ngân hàng"><input value={collect.bankRef} onChange={(e) => setCollect({ ...collect, bankRef: e.target.value })} className={inputCls} placeholder="Không bắt buộc" /></Field>
                </div>
                <Field label="Ghi chú"><input value={collect.note} onChange={(e) => setCollect({ ...collect, note: e.target.value })} className={inputCls} /></Field>
                <div className="flex justify-end gap-2"><Btn onClick={() => setCollect(null)}>Hủy</Btn><Btn kind="primary" icon={Wallet} disabled={busy || !(+collect.amount > 0)} onClick={doCollect}>Xác nhận đã nhận tiền</Btn></div>
              </div>
            )}
            {formErr && !refund && <span role="alert" className="text-sm text-t-bad">{formErr}</span>}
            {detail.transactions.length === 0 && <span className="text-[13px] text-a-muted">Đơn này chưa có giao dịch nào. <Link href={`/don-hang/${detail.orderCode}`} className="text-a-link underline">Xem đơn</Link></span>}
          </>
        )}
      </Modal>

      {/* Hoàn tiền: luôn xác nhận bằng nút danger */}
      <Modal
        open={!!refund}
        title="Hoàn tiền cho khách"
        onClose={() => setRefund(null)}
        footer={<><Btn onClick={() => setRefund(null)}>Hủy</Btn><Btn kind="danger" icon={Undo2} disabled={busy || !refund?.orderCode.trim() || !(+(refund?.amount ?? 0) > 0) || !refund?.reason.trim()} onClick={doRefund}>Xác nhận hoàn tiền</Btn></>}
      >
        {refund && (
          <>
            <span className="text-sm text-a-muted">Chỉ hoàn cho đơn <b>đã hủy</b> và đã nhận tiền, tối đa bằng số đã nhận trừ số đã hoàn. Đơn chuyển sang &quot;Hoàn tiền&quot;. Không hoàn tác được.</span>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Mã đơn"><input value={refund.orderCode} onChange={(e) => setRefund({ ...refund, orderCode: e.target.value })} className={inputCls} placeholder="WEB13532" /></Field>
              <Field label="Số tiền hoàn"><input type="number" min={1} value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} className={inputCls} /></Field>
              <Field label="Hoàn qua">
                <select value={refund.method} onChange={(e) => setRefund({ ...refund, method: e.target.value as PayTxMethod })} className={inputCls}>
                  {MANUAL_METHODS.map((m) => <option key={m} value={m}>{TX_METHOD_LABEL[m]}</option>)}
                </select>
              </Field>
              <Field label="Mã giao dịch hoàn"><input value={refund.bankRef} onChange={(e) => setRefund({ ...refund, bankRef: e.target.value })} className={inputCls} placeholder="Không bắt buộc" /></Field>
            </div>
            <Field label="Lý do"><input value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} className={inputCls} /></Field>
            {formErr && <span role="alert" className="text-sm text-t-bad">{formErr}</span>}
          </>
        )}
      </Modal>

      <Modal open={!!payload} title="Dữ liệu cổng thanh toán gửi về" onClose={() => setPayload(null)} width={680}>
        {payload && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm"><Badge>{payload.result}</Badge><span>{payload.t}</span><span className="text-a-muted">Chữ ký: {payload.signatureOk ? "hợp lệ" : "không hợp lệ"}{payload.ip ? ` · IP ${payload.ip}` : ""}</span></div>
            <span className="text-sm">{payload.message}</span>
            <pre className="max-h-[360px] overflow-auto rounded-md bg-a-sunk p-3 text-[12px] leading-5">{JSON.stringify(payload.payload, null, 2)}</pre>
          </>
        )}
      </Modal>
    </>
  );
}

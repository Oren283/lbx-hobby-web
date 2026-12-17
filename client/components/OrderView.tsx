"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import {
  METHOD_LABEL, PAYMENT_LABEL, RETURN_DAYS, RETURN_REASON_LABEL, RETURN_RESOLUTION_LABEL,
  type Order, type ReturnInfo, type ReturnReason, type ReturnResolution, type ShipStatus,
} from "@/lib/data";
import { vnd, cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { inputCls, pill } from "@/components/ui";
import { StatusPill } from "@/components/StatusPill";

/**
 * Chi tiết đơn cho khách: tiến trình, người nhận, sản phẩm, tiền, lịch sử, trả phần còn lại (API.md §8.24) và đổi trả (§8.23).
 * Dùng ở trang đơn của tài khoản và trang tra cứu đơn của khách vãng lai. `head` chèn nút riêng của trang (vd. Hủy đơn).
 */
export function OrderView({ o, head, onChanged }: { o: Order; head?: React.ReactNode; onChanged?: () => void }) {
  const flow: ShipStatus[] = o.method === "PICKUP" ? ["Chờ xác nhận", "Đang xử lý", "Đã giao hàng"] : ["Chờ xác nhận", "Đang xử lý", "Đang giao", "Đã giao hàng"];
  const step = flow.indexOf(o.ship);
  const sub = o.items.reduce((s, x) => s + x.price * x.qty, 0);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-medium">Đơn hàng #{o.code}</h1>
        <StatusPill s={o.paid} />
        <StatusPill s={o.ship} />
        {head}
      </div>
      {o.ship !== "Đã hủy" && (
        <div className="flex items-center">
          {flow.map((s, i) => {
            const done = i <= step;
            return (
              <div key={s} className={cx("flex items-center", i > 0 && "flex-1")}>
                {i > 0 && <div className={cx("mx-2 h-0.5 min-w-3 flex-1", done ? "bg-ok" : "bg-line")} />}
                <div className="flex items-center gap-2">
                  <span className={cx("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", done ? "bg-ok text-white" : "bg-page text-gray-500")}>
                    {done ? <Check size={14} /> : i + 1}
                  </span>
                  <span className={cx("hidden whitespace-nowrap text-[13px] sm:inline", done ? "font-medium" : "text-gray-500")}>{s}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <RemainderPay o={o} />
      <div className="grid gap-4 text-sm md:grid-cols-3">
        <div className="flex flex-col gap-1 rounded-card p-4 shadow-hairline"><b className="font-medium">Người nhận</b><span>{o.customer.name}</span><span className="text-gray-500">{o.customer.phone}</span></div>
        <div className="flex flex-col gap-1 rounded-card p-4 shadow-hairline"><b className="font-medium">{METHOD_LABEL[o.method]}</b><span className="text-gray-500">{o.address || "Nhận tại cửa hàng"}</span>{o.track && <span>Mã vận đơn: {o.carrier} {o.track}</span>}</div>
        <div className="flex flex-col gap-1 rounded-card p-4 shadow-hairline"><b className="font-medium">Thanh toán</b><span className="text-gray-500">{PAYMENT_LABEL[o.payment]}</span></div>
      </div>
      <div>
        {o.items.map((x) => (
          <div key={x.sku} className="flex justify-between gap-4 border-b border-line py-3 text-sm">
            <span>{x.name} <span className="text-gray-500">× {x.qty}</span>{x.deposit ? <span className="block text-xs text-gray-500">Đặt trước · cọc {vnd(x.deposit)}/sp</span> : null}</span>
            <span className="whitespace-nowrap">{vnd(x.price * x.qty)}</span>
          </div>
        ))}
        <div className="ml-auto flex max-w-[320px] flex-col gap-2 pt-3 text-sm">
          <div className="flex justify-between text-gray-500"><span>Tạm tính</span><span>{vnd(sub)}</span></div>
          <div className="flex justify-between text-gray-500"><span>Khuyến mãi</span><span>{o.discount ? `−${vnd(o.discount)}` : vnd(0)}</span></div>
          <div className="flex justify-between text-gray-500"><span>Phí vận chuyển</span><span>{vnd(o.fee)}</span></div>
          <div className="flex justify-between border-t border-line pt-2 text-base font-medium"><span>Tổng tiền</span><span className="text-brand">{vnd(o.total)}</span></div>
          {o.depositDue != null && <div className="flex justify-between text-gray-500"><span>Đặt cọc trước</span><span>{vnd(o.depositDue)}</span></div>}
          {o.depositDue != null && <div className="flex justify-between text-gray-500"><span>{o.paid === "Đã thanh toán" ? "Phần còn lại (đã thanh toán)" : "Phần còn lại"}</span><span>{vnd(o.total - o.depositDue)}</span></div>}
        </div>
      </div>
      {o.ship === "Đã giao hàng" && <OrderReturns o={o} onChanged={onChanged} />}
      <div>
        <h2 className="mb-3 font-medium">Lịch sử đơn hàng</h2>
        {[...o.log].reverse().map((l, i) => (
          <div key={i} className="flex gap-3 py-2">
            <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", i === 0 ? "bg-brand" : "bg-line")} />
            <div className="flex flex-col"><span className="text-sm">{l.msg}</span><span className="text-xs text-gray-500">{l.t}</span></div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Đơn đặt trước đã cọc: trả phần còn lại qua VNPay (API.md §8.24). */
export function RemainderPay({ o }: { o: Order }) {
  const { payVnpay } = useShop();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (o.paid !== "Đã đặt cọc" || o.remaining <= 0 || o.ship === "Đã hủy") return null;
  const pay = async () => {
    setBusy(true);
    setErr("");
    const r = await payVnpay(o.code);
    if (r.url) return window.location.assign(r.url);
    setBusy(false);
    setErr(r.error ?? "");
  };
  return (
    <div className="flex flex-col items-center gap-2 rounded-tile p-5 text-center text-sm shadow-hairline">
      <span>
        Đã nhận tiền cọc. Phần còn lại: <b className="text-brand">{vnd(o.remaining)}</b>
      </span>
      <span className="text-xs text-gray-500">Bạn có thể thanh toán ngay qua VNPay, hoặc trả khi nhận hàng.</span>
      <button onClick={pay} disabled={busy} className={pill("primary")}>{busy ? "Đang chuyển sang VNPay…" : `Thanh toán phần còn lại ${vnd(o.remaining)}`}</button>
      {err && <span role="alert" className="text-brand">{err}</span>}
    </div>
  );
}

const REASONS = Object.keys(RETURN_REASON_LABEL) as ReturnReason[];

/** Đổi trả sau khi giao (API.md §8.23): các yêu cầu đã gửi + form gửi yêu cầu mới khi còn hạn. */
function OrderReturns({ o, onChanged }: { o: Order; onChanged?: () => void }) {
  const { orderReturns, requestReturn } = useShop();
  const [info, setInfo] = useState<ReturnInfo | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<ReturnReason>("DEFECT");
  const [resolution, setResolution] = useState<ReturnResolution>("EXCHANGE");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const load = useCallback(() => orderReturns(o.code).then(setInfo), [o.code, orderReturns]);
  useEffect(() => {
    load();
  }, [load]);

  if (info === undefined) return null;
  if (info === null) return <p className="text-sm text-gray-500">Không tải được thông tin đổi trả, vui lòng thử lại sau.</p>;

  const picked = Object.entries(qty).filter(([, n]) => n > 0);
  const submit = async () => {
    if (!picked.length) return setErr("Chọn ít nhất 1 sản phẩm cần đổi trả.");
    if (note.trim().length < 10) return setErr("Vui lòng mô tả tình trạng sản phẩm (tối thiểu 10 kí tự).");
    setBusy(true);
    const e = await requestReturn(o.code, { items: picked.map(([sku, n]) => ({ sku, qty: n })), reason, resolution, note: note.trim() });
    setBusy(false);
    if (e) return setErr(e);
    setOpen(false);
    setQty({});
    setNote("");
    setSent(true);
    await load();
    onChanged?.();
  };

  return (
    <div className="flex flex-col gap-3 rounded-card p-4 shadow-hairline">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-medium"><RotateCcw size={18} /> Đổi trả</h2>
        {info.eligible && !open && (
          <button onClick={() => { setOpen(true); setErr(""); setSent(false); }} className={cx(pill("tertiary"), "ml-auto")}>Yêu cầu đổi trả</button>
        )}
      </div>
      <p className="text-[13px] text-gray-500">
        {info.eligible
          ? `Bạn được đổi trả trong ${RETURN_DAYS} ngày kể từ khi nhận hàng${info.deadline ? ` (đến ${info.deadline})` : ""}. Sản phẩm cần còn đủ hộp, phụ kiện; hàng đổi ý phải còn nguyên seal.`
          : info.reason}
      </p>
      {sent && <p className="text-sm text-ok">Đã gửi yêu cầu. LBX HOBBY sẽ liên hệ bạn để hướng dẫn gửi hàng.</p>}
      {open && (
        <div className="flex flex-col gap-3 border-t border-line pt-3 text-sm">
          <span className="font-medium">Sản phẩm cần đổi trả</span>
          {info.returnable.filter((x) => x.qty > 0).map((x) => (
            <label key={x.sku} className="flex items-center justify-between gap-3">
              <span>{x.name} <span className="text-gray-500">(còn {x.qty})</span></span>
              <select
                value={qty[x.sku] ?? 0}
                onChange={(e) => { setQty((q) => ({ ...q, [x.sku]: Number(e.target.value) })); setErr(""); }}
                className={cx(inputCls, "h-9 w-20")}
                aria-label={`Số lượng đổi trả ${x.name}`}
              >
                {Array.from({ length: x.qty + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          ))}
          <span className="font-medium">Lý do</span>
          {REASONS.map((r) => (
            <label key={r} className="flex items-center gap-2">
              <input type="radio" name={`reason-${o.code}`} checked={reason === r} onChange={() => setReason(r)} className="accent-brand" /> {RETURN_REASON_LABEL[r]}
            </label>
          ))}
          <span className="font-medium">Bạn muốn</span>
          <div className="flex flex-wrap gap-4">
            {(["EXCHANGE", "REFUND"] as const).map((r) => (
              <label key={r} className="flex items-center gap-2">
                <input type="radio" name={`resolution-${o.code}`} checked={resolution === r} onChange={() => setResolution(r)} className="accent-brand" /> {RETURN_RESOLUTION_LABEL[r]}
              </label>
            ))}
          </div>
          <textarea
            value={note}
            onChange={(e) => { setNote(e.target.value); setErr(""); }}
            rows={3}
            maxLength={1000}
            placeholder="Mô tả tình trạng sản phẩm (vd. gãy chốt khớp gối ở runner B)…"
            className="rounded-card p-3.5 text-sm leading-6 outline-none shadow-hairline"
          />
          {err && <span role="alert" className="text-[13px] text-brand">{err}</span>}
          <div className="flex justify-end gap-2">
            <button onClick={() => setOpen(false)} className="rounded-full px-5 py-2.5 text-sm shadow-hairline">Hủy</button>
            <button onClick={submit} disabled={busy} className={cx(pill("primary"), "h-10")}>{busy ? "Đang gửi…" : "Gửi yêu cầu"}</button>
          </div>
        </div>
      )}
      {info.items.map((r) => (
        <div key={r.code} className="flex flex-col gap-1 border-t border-line pt-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <b className="font-medium">{r.code}</b>
            <StatusPill s={r.status} />
            <span className="text-xs text-gray-500">{r.date}</span>
          </div>
          <span className="text-gray-700">{r.items.map((x) => `${x.name} × ${x.qty}`).join(", ")}</span>
          <span className="text-gray-500">{RETURN_REASON_LABEL[r.reason]} · {RETURN_RESOLUTION_LABEL[r.resolution]}{r.refundAmount ? ` · đã hoàn ${vnd(r.refundAmount)}` : ""}</span>
          {r.staffNote && <span className="rounded-card bg-page px-3 py-2 text-[13px]"><b className="font-semibold text-brand">LBX HOBBY:</b> {r.staffNote}</span>}
        </div>
      ))}
    </div>
  );
}

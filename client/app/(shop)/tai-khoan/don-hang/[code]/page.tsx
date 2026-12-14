"use client";
import Link from "next/link";
import { use, useState } from "react";
import { Check, ChevronLeft } from "lucide-react";
import { METHOD_LABEL, PAYMENT_LABEL, type ShipStatus } from "@/lib/data";
import { vnd, cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { pill } from "@/components/ui";
import { StatusPill } from "../StatusPill";

const REASONS = ["Muốn thay đổi địa chỉ giao hàng", "Muốn thay đổi sản phẩm", "Tìm thấy giá tốt hơn", "Không còn nhu cầu", "Lý do khác"];

export default function MyOrderDetail({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const { orders, cancelOrder } = useShop();
  const [cancel, setCancel] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const o = orders.find((x) => x.code === code);
  if (!o) return <p className="text-sm text-gray-500">Không tìm thấy đơn hàng {code}.</p>;
  const flow: ShipStatus[] = o.method === "PICKUP" ? ["Chờ xác nhận", "Đang xử lý", "Đã giao hàng"] : ["Chờ xác nhận", "Đang xử lý", "Đang giao", "Đã giao hàng"];
  const step = flow.indexOf(o.ship);
  const sub = o.items.reduce((s, x) => s + x.price * x.qty, 0);
  return (
    <div className="flex flex-col gap-6">
      <Link href="/tai-khoan/don-hang" className="flex w-fit items-center gap-1 text-sm text-accent"><ChevronLeft size={16} /> Đơn hàng của tôi</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-medium">Đơn hàng #{o.code}</h1>
        <StatusPill s={o.paid} />
        <StatusPill s={o.ship} />
        {o.ship === "Chờ xác nhận" && (
          <button onClick={() => { setErr(""); setCancel(true); }} className="ml-auto text-sm text-brand underline">Hủy đơn hàng</button>
        )}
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
          {o.depositDue != null && <div className="flex justify-between text-gray-500"><span>Còn lại khi nhận hàng</span><span>{vnd(o.total - o.depositDue)}</span></div>}
        </div>
      </div>
      <div>
        <h2 className="mb-3 font-medium">Lịch sử đơn hàng</h2>
        {[...o.log].reverse().map((l, i) => (
          <div key={i} className="flex gap-3 py-2">
            <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", i === 0 ? "bg-brand" : "bg-line")} />
            <div className="flex flex-col"><span className="text-sm">{l.msg}</span><span className="text-xs text-gray-500">{l.t}</span></div>
          </div>
        ))}
      </div>
      {cancel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-3" onClick={() => setCancel(false)}>
          <div className="flex w-full max-w-[440px] flex-col gap-4 rounded-lg bg-white p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-medium">Hủy đơn {o.code}?</h3>
            <div className="flex flex-col gap-2">
              {REASONS.map((r) => (
                <label key={r} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} className="accent-brand" /> {r}
                </label>
              ))}
            </div>
            {err && <p role="alert" className="text-sm text-brand">{err}</p>}
            <div className="flex justify-end gap-2">
              <button onClick={() => setCancel(false)} className="rounded-full px-5 py-2.5 text-sm shadow-hairline">Không</button>
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const e = await cancelOrder(o.code, reason);
                  setBusy(false);
                  if (e) setErr(e);
                  else setCancel(false);
                }}
                className={cx(pill("primary"), "h-10 disabled:opacity-60")}
              >
                Hủy đơn
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

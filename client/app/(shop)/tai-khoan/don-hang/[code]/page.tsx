"use client";
import Link from "next/link";
import { use, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { pill } from "@/components/ui";
import { OrderView } from "@/components/OrderView";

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
  return (
    <div className="flex flex-col gap-6">
      <Link href="/tai-khoan/don-hang" className="flex w-fit items-center gap-1 text-sm text-accent"><ChevronLeft size={16} /> Đơn hàng của tôi</Link>
      <OrderView
        o={o}
        head={o.ship === "Chờ xác nhận" && (
          <button onClick={() => { setErr(""); setCancel(true); }} className="ml-auto text-sm text-brand underline">Hủy đơn hàng</button>
        )}
      />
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

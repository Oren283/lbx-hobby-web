"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import type { Order } from "@/lib/data";
import { useShop } from "@/lib/store";
import { inputCls, pill } from "@/components/ui";
import { OrderView } from "@/components/OrderView";

/** Tra cứu đơn cho khách vãng lai (API.md §6.5 POST /orders/lookup): mã đơn + SĐT hoặc email đặt hàng. */
export function LookupView({ initialCode }: { initialCode: string }) {
  const { ready, user, lookupOrder, getOrder } = useShop();
  const [code, setCode] = useState(initialCode);
  const [contact, setContact] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  // ?code= (từ trang đặt hàng thành công): đơn đặt trên trình duyệt này mở thẳng, không cần nhập SĐT
  useEffect(() => {
    if (!ready || !initialCode) return;
    getOrder(initialCode).then((r) => r && setOrder(r.order), () => {});
  }, [ready, initialCode, getOrder]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return setErr("Vui lòng nhập mã đơn hàng.");
    if (!contact.trim()) return setErr("Vui lòng nhập số điện thoại hoặc email đặt hàng.");
    setBusy(true);
    const r = await lookupOrder(code.trim().toUpperCase(), contact.trim());
    setBusy(false);
    if (r.error) return setErr(r.error);
    setErr("");
    setOrder(r.order ?? null);
  };
  /** Sau khi gửi yêu cầu đổi trả: tải lại đơn (nhật ký mới) bằng khóa vừa lưu. */
  const reload = () => order && getOrder(order.code).then((r) => r && setOrder(r.order), () => {});

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 rounded-lg bg-white p-5 md:p-7">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-medium">Kiểm tra đơn hàng</h1>
          <p className="text-sm text-gray-500">
            Nhập mã đơn (vd. WEB13532, có trong email xác nhận đặt hàng) và số điện thoại hoặc email bạn dùng khi đặt hàng.
            {ready && user && <> Đơn của tài khoản xem tại <Link href="/tai-khoan/don-hang" className="text-accent">Đơn hàng của tôi</Link>.</>}
          </p>
        </div>
        <form onSubmit={submit} className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
          <input value={code} onChange={(e) => { setCode(e.target.value); setErr(""); }} placeholder="Mã đơn hàng" aria-label="Mã đơn hàng" className={inputCls} autoComplete="off" />
          <input value={contact} onChange={(e) => { setContact(e.target.value); setErr(""); }} placeholder="Số điện thoại hoặc email" aria-label="Số điện thoại hoặc email đặt hàng" className={inputCls} autoComplete="tel" />
          <button type="submit" disabled={busy} className={pill("primary")}><Search size={18} /> {busy ? "Đang tra cứu…" : "Tra cứu"}</button>
        </form>
        {err && <p role="alert" className="text-sm text-brand">{err}</p>}
      </div>
      {order && (
        <section className="rounded-lg bg-white p-5 md:p-7">
          <OrderView o={order} onChanged={reload} />
        </section>
      )}
    </div>
  );
}

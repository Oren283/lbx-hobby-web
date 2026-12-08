"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { CircleCheck } from "lucide-react";
import { METHOD_LABEL, PAYMENT_LABEL, type Order, type VietQR } from "@/lib/data";
import { vnd, cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { pill } from "@/components/ui";

export default function OrderSuccess({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const { user, ready, getOrder } = useShop();
  const [data, setData] = useState<{ order: Order; vietqr?: VietQR } | null | undefined>(undefined);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!ready) return;
    getOrder(code).then(setData, () => setErr("Không tải được đơn hàng. Vui lòng thử lại sau."));
  }, [ready, user, code, getOrder]);

  // Chờ chuyển khoản (QR hiện ở popup trang thanh toán): hỏi lại server mỗi 3 giây để cập nhật dòng trạng thái, dừng khi đã thanh toán,
  // khi tab bị ẩn, hoặc sau 15 phút. Không gọi SePay từ trình duyệt.
  const waiting = Boolean(data?.vietqr);
  useEffect(() => {
    if (!waiting) return;
    const until = Date.now() + 15 * 60_000;
    const t = setInterval(() => {
      if (Date.now() > until) return clearInterval(t);
      if (document.visibilityState !== "visible") return;
      getOrder(code).then((d) => d && setData(d), () => {});
    }, 3000);
    return () => clearInterval(t);
  }, [waiting, code, getOrder]);
  if (data === undefined && !err) return <div className="min-h-[50vh]" />;
  const o = data?.order;
  if (!o) {
    return (
      <div className="flex flex-col items-center gap-4 px-4 py-24 text-center">
        <p className="text-lg">{err || `Không tìm thấy đơn hàng ${code}.`}</p>
        <Link href="/" className={pill("primary")}>Về trang chủ</Link>
      </div>
    );
  }
  return (
    <div className="flex justify-center px-4 py-10">
      <div className="flex w-full max-w-[720px] flex-col gap-6 rounded-lg bg-white p-6 md:p-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <CircleCheck size={64} className="text-ok" strokeWidth={1.5} />
          <h1 className="text-2xl font-medium md:text-[28px]">Đặt hàng thành công!</h1>
          <p className="text-sm text-gray-500">
            Mã đơn hàng: <b className="text-ink-900">{o.code}</b>. Cảm ơn bạn đã mua sắm tại LBX HOBBY.
            {o.payment === "COD" ? <> Bạn sẽ thanh toán <b className="text-brand">{vnd(o.total)}</b> khi nhận hàng.</> : o.paid === "Đã thanh toán" ? " Đơn hàng đã được thanh toán." : " Đơn hàng đang chờ xác nhận thanh toán."}
          </p>
        </div>
        <div className="grid gap-4 rounded-tile p-5 text-sm shadow-hairline md:grid-cols-2">
          {[
            ["Người nhận", `${o.customer.name} · ${o.customer.phone}`],
            ["Giao nhận", METHOD_LABEL[o.method]],
            ["Địa chỉ", o.address || "—"],
            ["Thanh toán", PAYMENT_LABEL[o.payment]],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-col gap-1">
              <span className="text-gray-500">{k}</span>
              <span className="font-medium">{v}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-col">
          {o.items.map((x) => (
            <div key={x.sku} className="flex justify-between gap-4 border-b border-line py-3 text-sm">
              <span>{x.name} <span className="text-gray-500">× {x.qty}</span></span>
              <span className="whitespace-nowrap">{vnd(x.price * x.qty)}</span>
            </div>
          ))}
          {o.discount > 0 && <div className="flex justify-between py-2 text-sm text-gray-500"><span>Giảm giá</span><span>−{vnd(o.discount)}</span></div>}
          <div className="flex justify-between py-2 text-sm text-gray-500"><span>Phí vận chuyển</span><span>{o.fee ? vnd(o.fee) : "Miễn phí"}</span></div>
          <div className="flex justify-between pt-2 text-lg font-medium"><span>Tổng cộng</span><span className="text-brand">{vnd(o.total)}</span></div>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/" className={pill("secondary")}>Tiếp tục mua sắm</Link>
          <Link href={user ? `/tai-khoan/don-hang/${o.code}` : "/dang-nhap"} className={cx(pill("primary"))}>Theo dõi đơn hàng</Link>
        </div>
      </div>
    </div>
  );
}

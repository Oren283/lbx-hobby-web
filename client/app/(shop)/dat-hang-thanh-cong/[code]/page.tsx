"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useRef, useState } from "react";
import { CircleCheck, Copy } from "lucide-react";
import { METHOD_LABEL, PAYMENT_LABEL, type Order, type VietQR } from "@/lib/data";
import { vnd, cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { pill } from "@/components/ui";
import { RemainderPay } from "@/components/OrderView";

type Search = Record<string, string | string[] | undefined>;

export default function OrderSuccess({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Search> }) {
  const { code } = use(params);
  const search = use(searchParams);
  const router = useRouter();
  const { user, ready, getOrder, confirmVnpay, payVnpay } = useShop();
  const [data, setData] = useState<{ order: Order; vietqr?: VietQR } | null | undefined>(undefined);
  const [err, setErr] = useState("");
  const [vnp, setVnp] = useState<{ paid: boolean; message: string } | null>(null);
  const [paying, setPaying] = useState(false);
  const [payErr, setPayErr] = useState("");
  const handled = useRef("");

  // VNPay trả khách về đây kèm ?vnp_*: server xác minh chữ ký + ghi nhận trước, rồi bỏ query khỏi URL
  const vnpQuery = Object.fromEntries(Object.entries(search).filter((e): e is [string, string] => e[0].startsWith("vnp_") && typeof e[1] === "string"));
  const txnRef = vnpQuery.vnp_TxnRef ?? "";
  useEffect(() => {
    if (!ready) return;
    if (txnRef) {
      if (handled.current === txnRef) return;
      handled.current = txnRef;
      confirmVnpay(vnpQuery).then((r) => {
        setVnp(r.error ? { paid: false, message: r.error } : { paid: !!r.paid, message: r.message ?? "" });
        router.replace(`/dat-hang-thanh-cong/${code}`);
      });
      return;
    }
    getOrder(code).then(setData, () => setErr("Không tải được đơn hàng. Vui lòng thử lại sau."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user, code, getOrder, txnRef]);

  const retryVnpay = async () => {
    setPaying(true);
    setPayErr("");
    const r = await payVnpay(code);
    if (r.url) return window.location.assign(r.url);
    setPaying(false);
    setPayErr(r.error ?? "");
  };
  if (txnRef || (data === undefined && !err)) return <div className="flex min-h-[50vh] items-center justify-center text-sm text-gray-500">{txnRef ? "Đang xác nhận thanh toán VNPay…" : ""}</div>;
  const o = data?.order;
  const qr = data?.vietqr;
  const due = o?.depositDue ?? o?.total ?? 0;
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
            {o.payment === "COD" ? <> Bạn sẽ thanh toán <b className="text-brand">{vnd(o.total)}</b> khi nhận hàng.</> : o.paid === "Đã thanh toán" ? " Đơn hàng đã được thanh toán." : o.paid === "Đã đặt cọc" ? <> Đã nhận tiền cọc. Phần còn lại <b className="text-brand">{vnd(o.remaining)}</b> thanh toán online hoặc khi nhận hàng.</> : " Đơn hàng đang chờ xác nhận thanh toán."}
          </p>
        </div>
        {vnp && (
          <p className={cx("rounded border px-4 py-3 text-center text-sm", vnp.paid ? "border-ok/30 bg-ok/10 text-ok" : "border-brand/30 bg-brand-100 text-brand")}>
            {vnp.paid ? vnp.message : `Thanh toán VNPay chưa thành công: ${vnp.message}`}
          </p>
        )}
        {o.payment === "VNPAY" && o.paid === "Chờ thanh toán" && o.ship !== "Đã hủy" && (
          <div className="flex flex-col items-center gap-2 rounded-tile p-5 text-center text-sm shadow-hairline">
            <span>Đơn hàng chưa được thanh toán. {o.depositDue != null ? "Tiền cọc" : "Số tiền"}: <b className="text-brand">{vnd(due)}</b></span>
            <button onClick={retryVnpay} disabled={paying} className={pill("primary")}>{paying ? "Đang chuyển sang VNPay…" : "Thanh toán qua VNPay"}</button>
            {payErr && <span className="text-brand">{payErr}</span>}
          </div>
        )}
        <RemainderPay o={o} />
        {qr && (
          <div className="flex flex-col items-center gap-2 rounded-tile p-5 text-center text-sm shadow-hairline">
            <span className="font-medium">Quét mã VietQR để thanh toán</span>
            <img src={qr.qrUrl} alt={`Mã VietQR thanh toán đơn ${o.code}`} width={220} height={220} className="rounded-tile" />
            <span>Số tiền: <b className="text-brand">{vnd(qr.amount)}</b></span>
            <span className="flex items-center gap-1">
              Nội dung: <b>{qr.addInfo}</b>
              <button onClick={() => navigator.clipboard?.writeText(qr.addInfo)} aria-label="Sao chép nội dung chuyển khoản"><Copy size={14} /></button>
            </span>
            <span className="text-xs text-gray-500">{qr.accountName} · {qr.account}. Hệ thống tự xác nhận khi nhận được tiền.</span>
          </div>
        )}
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
          {o.depositDue != null && <div className="flex justify-between pt-2 text-sm text-gray-500"><span>Đặt cọc trước · còn lại khi nhận hàng</span><span>{vnd(o.depositDue)} · {vnd(o.total - o.depositDue)}</span></div>}
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/" className={pill("secondary")}>Tiếp tục mua sắm</Link>
          <Link href={user ? `/tai-khoan/don-hang/${o.code}` : `/tra-cuu-don-hang?code=${o.code}`} className={cx(pill("primary"))}>Theo dõi đơn hàng</Link>
        </div>
      </div>
    </div>
  );
}

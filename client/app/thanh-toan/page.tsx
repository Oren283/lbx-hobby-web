"use client";
/**
 * Trang thanh toán kiểu Sapo: KHÔNG có header/footer cửa hàng, font Roboto, nút xanh #357EBD.
 * Tổng tiền, phí ship, mã giảm giá do server tính (POST /checkout/quote); đặt hàng qua POST /orders (API.md §6.5).
 * Số tính tại chỗ (feeFor) chỉ để hiển thị trong lúc chờ báo giá.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Copy, ImageIcon, X, Ticket } from "lucide-react";
import { PromoDrawer, usePromos } from "@/components/PromoPicker";
import { METHOD_LABEL, PAYMENT_LABEL, type Store, type VietQR } from "@/lib/data";
import { vnd, cx } from "@/lib/format";
import { ApiError } from "@/lib/api";
import { loadStores, quote as fetchQuote, type Quote } from "@/lib/remote";
import { useShop } from "@/lib/store";
import { Img } from "@/components/ui";

const PROVINCES = ["TP Hồ Chí Minh", "Hà Nội", "Đà Nẵng", "Hải Phòng", "Cần Thơ", "Bình Dương", "Đồng Nai", "Khánh Hòa", "Thừa Thiên Huế", "Tỉnh thành khác"];
const feeFor = (prov: string) => (prov === "TP Hồ Chí Minh" || prov === "Hà Nội" ? 29000 : 39000);
/** "+84 912 345 678" → "0912345678" (server nhận dạng ^0\d{9,10}$) */
const normPhone = (p: string) => p.replace(/[\s.-]/g, "").replace(/^\+84/, "0");

const field = "h-11 w-full rounded border border-co-border bg-white px-3 text-sm text-co-ink outline-none placeholder:text-co-ph focus:border-co-blue";

function Radio({ on, onClick, children, right }: { on: boolean; onClick: () => void; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm text-co-ink-2 [&+&]:border-t [&+&]:border-co-border">
      <span className={cx("flex size-[18px] shrink-0 items-center justify-center rounded-full border", on ? "border-co-blue" : "border-co-border")}>
        {on && <span className="size-2 rounded-full bg-co-blue" />}
      </span>
      <span className="flex-1">{children}</span>
      {right}
    </button>
  );
}

export default function CheckoutPage() {
  const shop = useShop();
  const router = useRouter();
  const { cartProducts, subtotal, user } = shop;
  const [form, setForm] = useState({ email: "", name: "", phone: "", address: "", province: "", note: "" });
  const [method, setMethod] = useState<"SHIP" | "PICKUP">("SHIP");
  const [stores, setStores] = useState<Store[]>([]);
  const [store, setStore] = useState("");
  const [pay, setPay] = useState<"VIETQR" | "VNPAY" | "COD" | null>(null);
  const [code, setCode] = useState("");
  const [applied, setApplied] = useState(""); // mã đang áp dụng, server kiểm tra ở mỗi lần báo giá
  const [q, setQ] = useState<Quote | null>(null);
  const [promoMsg, setPromoMsg] = useState("");
  const promoList = usePromos();
  const [picking, setPicking] = useState(false);
  const [warn, setWarn] = useState("");
  const [busy, setBusy] = useState(false);
  const [qrOrder, setQrOrder] = useState<{ code: string; total: number; vietqr: VietQR } | null>(null);
  const [left, setLeft] = useState(900);
  const [vnpayUrl, setVnpayUrl] = useState("");

  // Chuyển sang VNPay trong effect: lúc này giỏ đã xóa và accessKey của đơn đã được lưu (localStorage)
  useEffect(() => {
    if (vnpayUrl) window.location.assign(vnpayUrl);
  }, [vnpayUrl]);

  // Mã đã chọn ở trang sản phẩm (đọc từ localStorage sau khi mount) → tự áp dụng
  useEffect(() => {
    if (shop.promoCode) {
      setCode(shop.promoCode);
      setApplied(shop.promoCode);
    }
  }, [shop.promoCode]);

  useEffect(() => {
    loadStores()
      .then((list) => {
        const open = list.filter((s) => s.status === "Mở cửa");
        setStores(open);
        setStore((cur) => cur || open[0]?.id || "");
      })
      .catch(() => setStores([]));
  }, []);

  // Báo giá lại khi giỏ / cách nhận / tỉnh / mã giảm giá đổi (chờ 300ms để không gọi liên tục khi đang gõ)
  const lines = cartProducts.map((l) => ({ sku: l.sku, qty: l.qty }));
  const linesKey = JSON.stringify(lines);
  useEffect(() => {
    if (!lines.length) {
      setQ(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const r = await fetchQuote({ items: lines, method, province: method === "SHIP" ? form.province : undefined, promoCode: applied || undefined });
        setQ(r);
        if (applied) setPromoMsg(r.promo?.freeShip ? "Đã áp dụng miễn phí vận chuyển." : `Đã giảm ${vnd(r.discount)}.`);
      } catch (e) {
        if (e instanceof ApiError && e.code.startsWith("PROMO_")) {
          // Mã không còn hợp lệ (vd. giỏ giảm dưới mức tối thiểu): bỏ mã, báo lý do
          setApplied("");
          shop.setPromoCode("");
          setPromoMsg(e.message);
        } else if (e instanceof ApiError && e.code === "OUT_OF_STOCK") {
          setWarn(`${e.message} Vui lòng giảm số lượng trong giỏ hàng.`);
          setQ(null);
        } else setQ(null);
      }
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linesKey, method, form.province, applied]);

  useEffect(() => {
    if (user) setForm((f) => ({ ...f, email: f.email || user.email, name: f.name || user.name, phone: f.phone || user.phone || "" }));
  }, [user]);
  useEffect(() => {
    if (!qrOrder) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [qrOrder]);

  const promo = q?.promo ?? null;
  const shipFee = method === "PICKUP" ? 0 : form.province ? feeFor(form.province) : 0;
  const fee = method === "SHIP" && !form.province ? 0 : (q?.fee ?? shipFee);
  const discount = q?.discount ?? 0;
  const sub = q?.subtotal ?? subtotal;
  const total = Math.max(0, sub - discount) + fee;
  // Hàng đặt trước có cọc: trả trước tiền cọc (+ hàng có sẵn, phí ship), phần còn lại khi nhận. Server tính lại (API.md §8.17)
  // Tính theo các số đang hiển thị (chưa chọn tỉnh thì chưa cộng phí ship), cùng công thức với server
  const dep = (l: (typeof cartProducts)[number]) => (l.p.deposit && l.p.deposit < l.p.price ? l.p.deposit : 0);
  const depositSum = cartProducts.reduce((s, l) => s + dep(l) * l.qty, 0);
  const remaining = cartProducts.reduce((s, l) => s + (dep(l) ? (l.p.price - dep(l)) * l.qty : 0), 0);
  const preorder = q ? q.depositDue != null : depositSum > 0;
  const depositDue = preorder ? Math.max(total - remaining, Math.min(total, depositSum)) : undefined;
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setForm({ ...form, [k]: e.target.value });
    setWarn("");
  };

  const applyPromo = () => {
    setPromoMsg("");
    shop.setPromoCode(""); // mã gõ tay thay cho mã đã chọn
    setApplied(code.trim().toUpperCase());
  };

  // Đơn đặt cọc không dùng COD
  useEffect(() => {
    if (preorder && pay === "COD") setPay(null);
  }, [preorder, pay]);

  const submit = async () => {
    if (!cartProducts.length) return setWarn("Giỏ hàng của bạn đang trống.");
    if (!form.name.trim()) return setWarn("Vui lòng nhập họ và tên.");
    const phone = normPhone(form.phone);
    if (!/^0\d{9,10}$/.test(phone)) return setWarn("Số điện thoại không hợp lệ.");
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return setWarn("Vui lòng nhập email hợp lệ để nhận thông tin đơn hàng.");
    if (method === "SHIP" && (!form.address.trim() || !form.province)) return setWarn("Vui lòng nhập địa chỉ và chọn tỉnh thành.");
    if (method === "PICKUP" && !store) return setWarn("Vui lòng chọn cửa hàng nhận hàng.");
    if (!pay) return setWarn("Vui lòng chọn phương thức thanh toán.");
    setBusy(true);
    const r = await shop.placeOrder({
      items: cartProducts.map((l) => ({ sku: l.sku, qty: l.qty, price: l.p.price })),
      customer: { name: form.name.trim(), phone, email: form.email.trim() },
      method,
      province: method === "SHIP" ? form.province : undefined,
      address: method === "SHIP" ? form.address.trim() : undefined,
      storeId: method === "PICKUP" ? store : null,
      payment: pay,
      promoCode: q?.promo?.code,
      note: form.note.trim() || undefined,
    });
    setBusy(false);
    if (!r.placed) {
      const field = r.fields ? Object.values(r.fields)[0] : "";
      return setWarn(field ? `${r.error} ${field}` : (r.error ?? ""));
    }
    shop.clearCart();
    shop.setPromoCode("");
    const { order, vietqr, vnpayUrl: payUrl } = r.placed;
    if (pay === "VNPAY" && payUrl) {
      setBusy(true);
      setVnpayUrl(payUrl);
    } else if (pay === "VIETQR" && vietqr) {
      setQrOrder({ code: order.code, total: vietqr.amount, vietqr });
      setLeft(900);
    } else router.push(`/dat-hang-thanh-cong/${order.code}`);
  };
  // Đơn đã tạo trên server: đóng QR hay bấm "đã chuyển khoản" đều sang trang thành công (QR vẫn hiện ở đó)
  const finish = () => {
    if (qrOrder) router.push(`/dat-hang-thanh-cong/${qrOrder.code}`);
  };

  return (
    <div className="min-h-screen bg-white font-checkout text-co-ink">
      <div className="mx-auto flex max-w-[1200px] flex-col-reverse lg:flex-row">
        {/* Cột trái: thông tin */}
        <div className="flex-1 px-4 py-6 lg:px-8 lg:py-10">
          <Link href="/" className="mb-6 block text-[28px] font-medium text-co-blue">LBX HOBBY</Link>
          <div className="grid gap-8 md:grid-cols-2">
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-medium">Thông tin nhận hàng</h2>
                {!user && <Link href="/dang-nhap" className="text-sm text-co-blue">Đăng nhập</Link>}
              </div>
              <input className={field} type="email" placeholder="Email" value={form.email} onChange={set("email")} autoComplete="email" />
              <input className={field} placeholder="Họ và tên" value={form.name} onChange={set("name")} />
              <input className={field} placeholder="Số điện thoại" value={form.phone} onChange={set("phone")} />
              {method === "SHIP" && (
                <>
                  <input className={field} placeholder="Địa chỉ (số nhà, đường, phường)" value={form.address} onChange={set("address")} />
                  <select className={cx(field, !form.province && "text-co-ph")} value={form.province} onChange={set("province")}>
                    <option value="">Tỉnh thành</option>
                    {PROVINCES.map((p) => <option key={p}>{p}</option>)}
                  </select>
                </>
              )}
              <textarea className={cx(field, "h-20 py-2")} placeholder="Ghi chú (tùy chọn)" value={form.note} onChange={set("note")} />
            </section>
            <section className="flex flex-col gap-6">
              <div className="flex flex-col gap-3">
                <h2 className="text-lg font-medium">Vận chuyển</h2>
                <div className="rounded border border-co-border">
                  <Radio on={method === "SHIP"} onClick={() => setMethod("SHIP")} right={<span>{method === "SHIP" && form.province ? (fee ? vnd(fee) : "Miễn phí") : "—"}</span>}>
                    {METHOD_LABEL.SHIP}
                  </Radio>
                  <Radio on={method === "PICKUP"} onClick={() => setMethod("PICKUP")} right={<span>Miễn phí</span>}>
                    {METHOD_LABEL.PICKUP}
                  </Radio>
                </div>
                {method === "PICKUP" && (
                  <select className={field} value={store} onChange={(e) => setStore(e.target.value)}>
                    {stores.length === 0 && <option value="">Không tải được danh sách cửa hàng</option>}
                    {stores.map((s) => <option key={s.id} value={s.id}>{s.name} – {s.address}</option>)}
                  </select>
                )}
                {method === "SHIP" && !form.province && (
                  <div className="rounded border border-co-alert-border bg-co-alert px-4 py-3 text-sm text-co-alert-ink">Vui lòng nhập thông tin giao hàng</div>
                )}
              </div>
              <div className="flex flex-col gap-3">
                <h2 className="text-lg font-medium">Thanh toán</h2>
                <div className="rounded border border-co-border">
                  <Radio on={pay === "VNPAY"} onClick={() => setPay("VNPAY")} right={<span className="rounded bg-co-blue px-1.5 text-xs font-bold text-white">VNPay</span>}>
                    {PAYMENT_LABEL.VNPAY}
                  </Radio>
                  {!preorder && (
                    <Radio on={pay === "COD"} onClick={() => setPay("COD")}>
                      {PAYMENT_LABEL.COD}
                    </Radio>
                  )}
                </div>
                {preorder && <p className="text-sm text-co-label">Đơn có hàng đặt trước: thanh toán tiền cọc online, phần còn lại trả khi nhận hàng.</p>}
              </div>
            </section>
          </div>
        </div>

        {/* Cột phải: tóm tắt */}
        <aside className="border-co-divider bg-co-summary px-4 py-6 lg:w-[420px] lg:border-l lg:px-8 lg:py-10">
          <h2 className="mb-4 border-b border-co-divider pb-4 text-lg font-medium">Đơn hàng ({cartProducts.reduce((s, l) => s + l.qty, 0)} sản phẩm)</h2>
          <div className="flex max-h-[320px] flex-col gap-4 overflow-y-auto">
            {cartProducts.length === 0 && <p className="text-sm text-co-label">Giỏ hàng trống. <Link href="/" className="text-co-blue">Tiếp tục mua sắm</Link></p>}
            {cartProducts.map((l) => (
              <div key={l.sku} className="flex items-center gap-3">
                <span className="relative flex size-12 shrink-0 items-center justify-center rounded-lg border border-co-border bg-white">
                  {l.p.images[0] ? <Img className="size-full rounded-lg" src={l.p.images[0]} alt={l.p.name} sizes="48px" /> : <ImageIcon size={18} className="text-slate-ph" />}
                  <span className="absolute -right-2 -top-2 flex size-5 items-center justify-center rounded-full bg-co-blue text-[11px] text-white">{l.qty}</span>
                </span>
                <span className="flex flex-1 flex-col text-sm leading-5 text-co-ink-2">{l.p.name}{l.p.deposit && l.p.deposit < l.p.price ? <span className="text-xs text-co-label">Đặt trước · cọc {vnd(l.p.deposit)}/sp</span> : null}</span>
                <span className="text-sm text-co-ink-2">{vnd(l.p.price * l.qty)}</span>
              </div>
            ))}
          </div>
          <div className="my-5 flex gap-2 border-y border-co-divider py-5">
            <input className={field} placeholder="Nhập mã giảm giá" value={code} onChange={(e) => { setCode(e.target.value); setPromoMsg(""); if (applied) setApplied(""); }} onKeyDown={(e) => e.key === "Enter" && code.trim() && applyPromo()} />
            <button onClick={applyPromo} disabled={!code.trim()} className="h-11 shrink-0 rounded bg-co-btn px-4 text-sm text-white disabled:bg-co-btn-disabled">Áp dụng</button>
          </div>
          {promoList.length > 0 && (
            <button onClick={() => setPicking(true)} className="-mt-2 mb-4 flex items-center gap-1.5 text-sm text-co-blue">
              <Ticket size={15} /> Chọn mã giảm giá ({promoList.length})
            </button>
          )}
          {picking && <PromoDrawer list={promoList} onClose={() => setPicking(false)} onPick={(c) => { setCode(c); setPromoMsg(""); setApplied(c); }} />}
          {promoMsg && <p className={cx("-mt-3 mb-4 text-sm", promo ? "text-ok" : "text-brand")}>{promoMsg}</p>}
          <dl className="flex flex-col gap-3 border-b border-co-divider pb-5 text-sm text-co-ink-2">
            <div className="flex justify-between"><dt>Tạm tính</dt><dd>{vnd(sub)}</dd></div>
            {discount > 0 && <div className="flex justify-between"><dt>Giảm giá ({promo?.code})</dt><dd>−{vnd(discount)}</dd></div>}
            <div className="flex justify-between"><dt>Phí vận chuyển</dt><dd>{method === "SHIP" && !form.province ? "—" : fee ? vnd(fee) : "Miễn phí"}</dd></div>
          </dl>
          <div className="flex items-center justify-between py-5">
            <span className="text-base">Tổng cộng</span>
            <span className="text-[22px] text-co-blue">{vnd(total)}</span>
          </div>
          {preorder && (
            <dl className="-mt-2 mb-5 flex flex-col gap-2 text-sm text-co-ink-2">
              <div className="flex justify-between font-medium text-co-ink"><dt>Đặt cọc trước</dt><dd className="text-co-blue">{vnd(depositDue ?? 0)}</dd></div>
              <div className="flex justify-between"><dt>Còn lại khi nhận hàng</dt><dd>{vnd(total - (depositDue ?? 0))}</dd></div>
            </dl>
          )}
          {warn && <p className="mb-3 rounded border border-brand/30 bg-brand-100 px-3 py-2 text-sm text-brand">{warn}</p>}
          <div className="flex items-center justify-between gap-4">
            <button onClick={() => { router.back(); shop.setDrawerOpen(true); }} className="text-sm text-co-blue">‹ Quay về giỏ hàng</button>
            <button onClick={submit} disabled={busy} className="h-12 rounded bg-co-btn px-8 text-sm font-medium text-white hover:brightness-95 disabled:bg-co-btn-disabled">{vnpayUrl ? "ĐANG CHUYỂN SANG VNPAY…" : busy ? "ĐANG ĐẶT…" : "ĐẶT HÀNG"}</button>
          </div>
        </aside>
      </div>

      {qrOrder && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 px-3 py-[6vh]">
          <div className="w-full max-w-[460px] rounded-lg bg-white p-6 text-center">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-medium">Quét mã để thanh toán</h3>
              <button onClick={finish} aria-label="Đóng"><X size={20} /></button>
            </div>
            <img src={qrOrder.vietqr.qrUrl} alt={`Mã VietQR thanh toán đơn ${qrOrder.code}`} width={240} height={240} className="mx-auto my-4 rounded border border-co-border" />
            <p className="text-sm text-co-ink-2">Số tiền: <b className="text-co-blue">{vnd(qrOrder.total)}</b></p>
            <p className="mt-1 flex items-center justify-center gap-1 text-sm text-co-ink-2">
              Nội dung: <b>{qrOrder.code}</b>
              <button onClick={() => navigator.clipboard?.writeText(qrOrder.code)} aria-label="Sao chép"><Copy size={14} /></button>
            </p>
            <p className="mt-3 text-xs text-co-label">Mã QR hết hạn sau {String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}. Hệ thống tự xác nhận khi nhận được tiền (webhook).</p>
            <button onClick={finish} className="mt-5 h-11 w-full rounded bg-co-btn text-sm font-medium text-white">Tôi đã chuyển khoản</button>
          </div>
        </div>
      )}
    </div>
  );
}

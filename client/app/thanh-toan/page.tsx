"use client";
/**
 * Trang thanh toán kiểu Sapo: KHÔNG có header/footer cửa hàng, font Roboto, nút xanh #357EBD.
 * Đặt hàng hiện lưu localStorage; khi có backend gọi POST /api/orders (docs/API.md).
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Copy, ImageIcon, X } from "lucide-react";
import { checkPromo, METHOD_LABEL, PAYMENT_LABEL, STORES, type Order } from "@/lib/data";
import { nowVN, vnd, cx } from "@/lib/format";
import { useShop } from "@/lib/store";

const PROVINCES = ["TP Hồ Chí Minh", "Hà Nội", "Đà Nẵng", "Hải Phòng", "Cần Thơ", "Bình Dương", "Đồng Nai", "Khánh Hòa", "Thừa Thiên Huế", "Tỉnh thành khác"];
const feeFor = (prov: string) => (prov === "TP Hồ Chí Minh" || prov === "Hà Nội" ? 29000 : 39000);
const BANK = { bin: "970407", account: "19036000000000", name: "LBX HOBBY" }; // Techcombank — thay bằng tài khoản thật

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
  const [store, setStore] = useState(STORES[0].id);
  const [pay, setPay] = useState<"VIETQR" | "COD" | null>(null);
  const [code, setCode] = useState("");
  const [promo, setPromo] = useState<{ code: string; discount: number; freeShip: boolean } | null>(null);
  const [promoMsg, setPromoMsg] = useState("");
  const [warn, setWarn] = useState("");
  const [qrOrder, setQrOrder] = useState<Order | null>(null);
  const [left, setLeft] = useState(900);

  useEffect(() => {
    if (user) setForm((f) => ({ ...f, email: f.email || user.email, name: f.name || user.name, phone: f.phone || user.phone || "" }));
  }, [user]);
  useEffect(() => {
    if (!qrOrder) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [qrOrder]);

  const shipFee = method === "PICKUP" ? 0 : form.province ? feeFor(form.province) : 0;
  const fee = promo?.freeShip ? 0 : shipFee;
  const discount = promo?.discount ?? 0;
  const total = Math.max(0, subtotal - discount) + fee;
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setForm({ ...form, [k]: e.target.value });
    setWarn("");
  };

  const applyPromo = () => {
    const r = checkPromo(code, subtotal);
    if (!r.ok) { setPromo(null); setPromoMsg(r.msg); return; }
    setPromo({ code: r.promo.code, discount: r.discount, freeShip: r.freeShip });
    setPromoMsg(r.freeShip ? "Đã áp dụng miễn phí vận chuyển." : `Đã giảm ${vnd(r.discount)}.`);
  };

  const build = (): Order => {
    const st = STORES.find((s) => s.id === store)!;
    const orderCode = "WEB" + String(13532 + Math.floor(Math.random() * 9000));
    const date = nowVN();
    return {
      code: orderCode,
      date,
      customer: { name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim() },
      address: method === "SHIP" ? [form.address.trim(), form.province].filter(Boolean).join(", ") : `Nhận tại ${st.name}`,
      method,
      fee,
      payment: pay!,
      paid: "Chờ thanh toán",
      ship: "Chờ xác nhận",
      track: "",
      note: form.note.trim(),
      promoCode: promo?.code,
      discount,
      items: cartProducts.map((l) => ({ sku: l.sku, name: l.p.name, price: l.p.price, qty: l.qty })),
      total,
      log: [{ t: date, msg: "Đơn hàng được tạo từ website", by: "Hệ thống" }],
    };
  };

  const finish = (o: Order) => {
    shop.placeOrder(o);
    shop.clearCart();
    router.push(`/dat-hang-thanh-cong/${o.code}`);
  };

  const submit = () => {
    if (!cartProducts.length) return setWarn("Giỏ hàng của bạn đang trống.");
    if (!form.name.trim()) return setWarn("Vui lòng nhập họ và tên.");
    if (!/^(0|\+84)\d{9,10}$/.test(form.phone.replace(/\s/g, ""))) return setWarn("Số điện thoại không hợp lệ.");
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email)) return setWarn("Email không hợp lệ.");
    if (method === "SHIP" && (!form.address.trim() || !form.province)) return setWarn("Vui lòng nhập địa chỉ và chọn tỉnh thành.");
    if (!pay) return setWarn("Vui lòng chọn phương thức thanh toán.");
    const o = build();
    if (pay === "VIETQR") { setQrOrder(o); setLeft(900); } else finish(o);
  };

  const qrUrl = qrOrder
    ? `https://img.vietqr.io/image/${BANK.bin}-${BANK.account}-compact2.png?amount=${qrOrder.total}&addInfo=${qrOrder.code}&accountName=${encodeURIComponent(BANK.name)}`
    : "";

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
              <input className={field} placeholder="Email (tùy chọn)" value={form.email} onChange={set("email")} />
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
                    {STORES.map((s) => <option key={s.id} value={s.id}>{s.name} – {s.address}</option>)}
                  </select>
                )}
                {method === "SHIP" && !form.province && (
                  <div className="rounded border border-co-alert-border bg-co-alert px-4 py-3 text-sm text-co-alert-ink">Vui lòng nhập thông tin giao hàng</div>
                )}
              </div>
              <div className="flex flex-col gap-3">
                <h2 className="text-lg font-medium">Thanh toán</h2>
                <div className="rounded border border-co-border">
                  <Radio on={pay === "VIETQR"} onClick={() => setPay("VIETQR")} right={<span className="rounded bg-co-blue px-1.5 text-xs font-bold text-white">QR</span>}>
                    {PAYMENT_LABEL.VIETQR}
                  </Radio>
                  <Radio on={pay === "COD"} onClick={() => setPay("COD")}>
                    {PAYMENT_LABEL.COD}
                  </Radio>
                </div>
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
                  <ImageIcon size={18} className="text-slate-ph" />
                  <span className="absolute -right-2 -top-2 flex size-5 items-center justify-center rounded-full bg-co-blue text-[11px] text-white">{l.qty}</span>
                </span>
                <span className="flex-1 text-sm leading-5 text-co-ink-2">{l.p.name}</span>
                <span className="text-sm text-co-ink-2">{vnd(l.p.price * l.qty)}</span>
              </div>
            ))}
          </div>
          <div className="my-5 flex gap-2 border-y border-co-divider py-5">
            <input className={field} placeholder="Nhập mã giảm giá" value={code} onChange={(e) => { setCode(e.target.value); setPromoMsg(""); }} onKeyDown={(e) => e.key === "Enter" && code.trim() && applyPromo()} />
            <button onClick={applyPromo} disabled={!code.trim()} className="h-11 shrink-0 rounded bg-co-btn px-4 text-sm text-white disabled:bg-co-btn-disabled">Áp dụng</button>
          </div>
          {promoMsg && <p className={cx("-mt-3 mb-4 text-sm", promo ? "text-ok" : "text-brand")}>{promoMsg}</p>}
          <dl className="flex flex-col gap-3 border-b border-co-divider pb-5 text-sm text-co-ink-2">
            <div className="flex justify-between"><dt>Tạm tính</dt><dd>{vnd(subtotal)}</dd></div>
            {discount > 0 && <div className="flex justify-between"><dt>Giảm giá ({promo?.code})</dt><dd>−{vnd(discount)}</dd></div>}
            <div className="flex justify-between"><dt>Phí vận chuyển</dt><dd>{method === "SHIP" && !form.province ? "—" : fee ? vnd(fee) : "Miễn phí"}</dd></div>
          </dl>
          <div className="flex items-center justify-between py-5">
            <span className="text-base">Tổng cộng</span>
            <span className="text-[22px] text-co-blue">{vnd(total)}</span>
          </div>
          {warn && <p className="mb-3 rounded border border-brand/30 bg-brand-100 px-3 py-2 text-sm text-brand">{warn}</p>}
          <div className="flex items-center justify-between gap-4">
            <button onClick={() => { router.back(); shop.setDrawerOpen(true); }} className="text-sm text-co-blue">‹ Quay về giỏ hàng</button>
            <button onClick={submit} className="h-12 rounded bg-co-btn px-8 text-sm font-medium text-white hover:brightness-95">ĐẶT HÀNG</button>
          </div>
        </aside>
      </div>

      {qrOrder && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 px-3 py-[6vh]">
          <div className="w-full max-w-[460px] rounded-lg bg-white p-6 text-center">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-medium">Quét mã để thanh toán</h3>
              <button onClick={() => setQrOrder(null)} aria-label="Đóng"><X size={20} /></button>
            </div>
            <img src={qrUrl} alt="Mã VietQR" width={240} height={240} className="mx-auto my-4 rounded border border-co-border" />
            <p className="text-sm text-co-ink-2">Số tiền: <b className="text-co-blue">{vnd(qrOrder.total)}</b></p>
            <p className="mt-1 flex items-center justify-center gap-1 text-sm text-co-ink-2">
              Nội dung: <b>{qrOrder.code}</b>
              <button onClick={() => navigator.clipboard?.writeText(qrOrder.code)} aria-label="Sao chép"><Copy size={14} /></button>
            </p>
            <p className="mt-3 text-xs text-co-label">Mã QR hết hạn sau {String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}. Hệ thống tự xác nhận khi nhận được tiền (webhook).</p>
            <button onClick={() => finish(qrOrder)} className="mt-5 h-11 w-full rounded bg-co-btn text-sm font-medium text-white">Tôi đã chuyển khoản</button>
          </div>
        </div>
      )}
    </div>
  );
}

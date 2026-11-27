"use client";
import { use, useState } from "react";
import { Banknote, Check, PackageCheck, Printer, Truck, Undo2, X, type LucideIcon } from "lucide-react";
import { METHOD_LABEL, PAYMENT_LABEL, SHIP_FLOW, type Order, type ShipStatus } from "@/lib/data";
import { vnd, cx } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Table, Thumb, inputCls } from "@/components/ui";

const CARRIERS = ["GHN", "GHTK", "Viettel Post", "J&T"];

function printInvoice(o: Order) {
  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) return;
  const rows = o.items.map((x) => `<tr><td>${x.name}<br><small>${x.sku}</small></td><td align=right>${vnd(x.price)}</td><td align=center>${x.qty}</td><td align=right>${vnd(x.price * x.qty)}</td></tr>`).join("");
  w.document.write(`<!doctype html><meta charset=utf-8><title>Hóa đơn ${o.code}</title><style>body{font:14px system-ui;padding:32px;color:#1a1a1a}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #e5e7eb;padding:8px;text-align:left}h1{color:#e30613}</style>
  <h1>LBX HOBBY</h1><p>Hóa đơn <b>${o.code}</b> · ${o.date}</p><p>${o.customer.name} · ${o.customer.phone}<br>${o.address || METHOD_LABEL[o.method]}</p>
  <table><tr><th>Sản phẩm</th><th align=right>Đơn giá</th><th>SL</th><th align=right>Thành tiền</th></tr>${rows}</table>
  <p align=right>Khuyến mãi: −${vnd(o.discount)}<br>Phí vận chuyển: ${vnd(o.fee)}<br><b>Tổng: ${vnd(o.total)}</b></p><script>print()</script>`);
  w.document.close();
}

export default function OrderDetail({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const { orders, updateOrder, user } = useAdmin();
  const o = orders.find((x) => x.code === code);
  const [track, setTrack] = useState(o?.track ?? "");
  const [carrier, setCarrier] = useState(o?.carrier ?? "GHN");
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);
  if (!o || !user) return <PageHead back={["Danh sách đơn hàng", "/don-hang"]} title={`Không tìm thấy đơn ${code}`} />;

  const role = user.role;
  const canCancel = ["owner", "manager", "sales"].includes(role);
  const canPay = ["owner", "manager", "sales"].includes(role);
  const pickup = o.method === "PICKUP";
  const flow: ShipStatus[] = pickup ? ["Chờ xác nhận", "Đang xử lý", "Đã giao hàng"] : ["Chờ xác nhận", "Đang xử lý", "Đang giao", "Đã giao hàng"];
  const step = SHIP_FLOW.indexOf(o.ship);
  const NEXT: Partial<Record<ShipStatus, [string, ShipStatus, LucideIcon]>> = {
    "Chờ xác nhận": ["Xác nhận đơn", "Đang xử lý", Check],
    "Đang xử lý": pickup ? ["Khách đã nhận hàng", "Đã giao hàng", PackageCheck] : ["Giao cho vận chuyển", "Đang giao", Truck],
    "Đang giao": ["Đánh dấu đã giao", "Đã giao hàng", PackageCheck],
  };
  // Kho chỉ được cập nhật giao hàng, không xác nhận đơn mới
  const next = role === "warehouse" && o.ship === "Chờ xác nhận" ? undefined : NEXT[o.ship];
  const needTrack = !!next && next[1] === "Đang giao" && !track.trim();
  const sub = o.items.reduce((s, x) => s + x.price * x.qty, 0);
  const row = (l: string, v: string, big?: boolean) => (
    <div className={cx("flex justify-between gap-3 py-2", big && "border-t border-a-line")}>
      <span className={big ? "text-[15px] font-semibold" : "text-sm text-a-muted"}>{l}</span>
      <span className={big ? "text-xl font-bold text-brand" : "text-sm font-medium"}>{v}</span>
    </div>
  );

  return (
    <>
      <PageHead
        back={["Danh sách đơn hàng", "/don-hang"]}
        title={<span className="flex flex-wrap items-center gap-2.5">Đơn {o.code}<Badge>{o.paid}</Badge><Badge>{o.ship}</Badge></span>}
        sub={`Tạo lúc ${o.date} · Website`}
        right={
          <>
            <Btn icon={Printer} onClick={() => printInvoice(o)}>In hóa đơn</Btn>
            {canCancel && o.ship !== "Đã hủy" && o.ship !== "Đã giao hàng" && <Btn kind="danger" icon={X} onClick={() => setConfirm(true)}>Hủy đơn</Btn>}
            {next && (
              <Btn
                kind="primary"
                icon={next[2]}
                disabled={needTrack}
                onClick={() => updateOrder(o.code, { ship: next[1], track, carrier }, `${next[0]}${next[1] === "Đang giao" ? ` · ${carrier} ${track}` : ""}`)}
              >
                {next[0]}
              </Btn>
            )}
          </>
        }
      />
      {o.ship !== "Đã hủy" && (
        <Card pad="p-4">
          <div className="flex items-center">
            {flow.map((s, i) => {
              const done = SHIP_FLOW.indexOf(s) <= step;
              return (
                <div key={s} className={cx("flex items-center", i > 0 && "flex-1")}>
                  {i > 0 && <div className={cx("mx-2 h-0.5 min-w-3 flex-1", done ? "bg-t-ok" : "bg-a-line")} />}
                  <div className="flex items-center gap-2">
                    <span className={cx("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", done ? "bg-t-ok text-white" : "bg-a-hover text-a-muted")}>
                      {done ? <Check size={14} /> : i + 1}
                    </span>
                    <span className={cx("hidden whitespace-nowrap text-[13px] sm:inline", done ? "font-semibold" : "text-a-muted")}>{s}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={`Sản phẩm (${o.items.reduce((s, x) => s + x.qty, 0)})`}>
            <Table
              minWidth={520}
              rows={o.items}
              cols={[
                { h: "Sản phẩm", r: (x) => <div className="flex items-center gap-3"><Thumb s={52} /><div className="flex min-w-0 flex-col"><span className="font-medium">{x.name}</span><span className="text-[13px] text-a-muted">Mã sản phẩm: {x.sku}</span></div></div> },
                { h: "Đơn giá", w: "100px", align: "right", r: (x) => vnd(x.price) },
                { h: "SL", w: "40px", align: "center", r: (x) => x.qty },
                { h: "Tổng", w: "110px", align: "right", r: (x) => <span className="font-semibold">{vnd(x.price * x.qty)}</span> },
              ]}
            />
            <div className="ml-auto w-full max-w-[360px]">
              {row("Tạm tính", vnd(sub))}
              {row(`Khuyến mãi${o.promoCode ? ` (${o.promoCode})` : ""}`, o.discount ? "−" + vnd(o.discount) : vnd(0))}
              {row("Phí vận chuyển", vnd(o.fee))}
              {row("Tổng tiền", vnd(o.total), true)}
            </div>
          </Card>
          <Card title="Lịch sử đơn hàng">
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) { updateOrder(o.code, {}, "Ghi chú: " + note.trim()); setNote(""); } }}>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Thêm ghi chú nội bộ…" className={inputCls} />
              <Btn type="submit" disabled={!note.trim()}>Lưu</Btn>
            </form>
            <div className="flex flex-col">
              {[...o.log].reverse().map((l, i) => (
                <div key={i} className={cx("flex gap-3 py-2.5", i > 0 && "border-t border-a-line")}>
                  <span className={cx("mt-[7px] size-2 shrink-0 rounded-full", i === 0 ? "bg-brand" : "bg-a-line")} />
                  <div className="flex min-w-0 flex-col"><span className="text-sm">{l.msg}</span><span className="text-xs text-a-muted">{l.t} · {l.by}</span></div>
                </div>
              ))}
            </div>
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Card title="Khách hàng">
            <div className="flex flex-col gap-0.5 text-sm">
              <span className="text-[15px] font-semibold">{o.customer.name}</span>
              <span className="text-a-muted">{o.customer.email || "—"}</span>
              <span className="text-a-muted">Số điện thoại: {o.customer.phone}</span>
            </div>
          </Card>
          <Card title="Giao nhận">
            <div className="flex flex-col gap-0.5 text-sm">
              <span className="font-medium">{METHOD_LABEL[o.method]}</span>
              <span className="text-a-muted">{o.address ? `Địa chỉ: ${o.address}` : "Khách đến lấy tại cửa hàng"}</span>
              <span className="text-a-muted">Ghi chú: {o.note || "Không có ghi chú"}</span>
            </div>
            {!pickup && (
              <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-2">
                <Field label="Đơn vị">
                  <select value={carrier} onChange={(e) => setCarrier(e.target.value)} className={inputCls} disabled={o.ship !== "Đang xử lý"}>
                    {CARRIERS.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </Field>
                <Field label="Mã vận đơn">
                  <input value={track} onChange={(e) => setTrack(e.target.value)} placeholder="Nhập khi giao cho vận chuyển" className={inputCls} disabled={o.ship !== "Đang xử lý"} />
                </Field>
              </div>
            )}
            {needTrack && <span className="text-[13px] text-t-warn">Cần nhập mã vận đơn trước khi giao.</span>}
          </Card>
          <Card title="Thanh toán">
            <div className="flex flex-col gap-1.5 text-sm"><span>{PAYMENT_LABEL[o.payment]}</span><span><Badge>{o.paid}</Badge></span></div>
            {canPay && o.paid === "Chờ thanh toán" && o.ship !== "Đã hủy" && (
              <Btn icon={Banknote} onClick={() => updateOrder(o.code, { paid: "Đã thanh toán" }, `Xác nhận đã thu ${vnd(o.total)}`)}>Xác nhận đã thanh toán</Btn>
            )}
            {canPay && o.paid === "Đã thanh toán" && o.ship === "Đã hủy" && (
              <Btn kind="danger" icon={Undo2} onClick={() => updateOrder(o.code, { paid: "Hoàn tiền" }, `Hoàn tiền ${vnd(o.total)}`)}>Hoàn tiền cho khách</Btn>
            )}
          </Card>
        </div>
      </div>
      <Modal
        open={confirm}
        title={`Hủy đơn ${o.code}?`}
        onClose={() => setConfirm(false)}
        width={440}
        footer={<><Btn onClick={() => setConfirm(false)}>Không</Btn><Btn kind="primary" onClick={() => { updateOrder(o.code, { ship: "Đã hủy" }, "Đơn hàng đã bị hủy"); setConfirm(false); }}>Hủy đơn</Btn></>}
      >
        <span className="text-sm text-a-muted">
          Khách sẽ nhận thông báo qua email. {o.stockOut ? "Hàng đã xuất kho sẽ được nhập lại (phiếu Khách trả hàng). " : ""}
          {o.paid === "Đã thanh toán" ? "Đơn đã thanh toán, bạn có thể hoàn tiền sau khi hủy." : ""}
        </span>
      </Modal>
    </>
  );
}

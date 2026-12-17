"use client";
import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, Check, CheckCheck, CirclePause, CirclePlay, PackagePlus, Pencil, Rocket, Wallet, X } from "lucide-react";
import type { Preorder, PreorderOrder } from "@/lib/data";
import { cx, vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Table, Thumb, inputCls } from "@/components/ui";
import { PreorderForm } from "../PreorderForm";

type Detail = Preorder & { orders: PreorderOrder[] };
const dmy = (ymd: string) => ymd.split("-").reverse().join("/");
const RANK: Record<Preorder["status"], number> = { "Đang nhận cọc": 0, "Chờ phát hành": 1, "Đã phát hành": 2, "Hàng đã về": 3, "Hoàn tất": 4, "Đã hủy": -1 };

export default function PreorderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, products, suppliers, branches, preordersCall } = useAdmin();
  const [c, setC] = useState<Detail | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(false);
  const [receive, setReceive] = useState<{ supplierId: string; storeId: string; qty: string; unitCost: string; note: string } | null>(null);
  const [cancelOrder, setCancelOrder] = useState<{ o: PreorderOrder; reason: string } | null>(null);
  const [confirm, setConfirm] = useState<"complete" | "cancel" | null>(null);

  const load = useCallback(async () => {
    const r = await preordersCall((api) => api.get(id));
    setLoadErr(r.error ?? "");
    if (r.data) setC(r.data);
  }, [preordersCall, id]);
  useEffect(() => {
    load();
  }, [load]);

  if (!c || !user) return <PageHead back={["Hàng đặt trước", "/dat-truoc"]} title={loadErr || "Đang tải đợt đặt trước…"} />;

  const role = user.role;
  const managers = role === "owner" || role === "manager";
  const money = managers || role === "sales";
  const stock = managers || role === "warehouse";
  const rank = RANK[c.status];
  const live = c.orders.filter((o) => o.ship !== "Đã hủy");
  const activeSup = suppliers.filter((s) => s.status === "Đang hợp tác");
  const product = products.find((p) => p.sku === c.sku);

  /** Chạy thao tác, hiện lỗi tiếng Việt nếu có, rồi tải lại đợt. */
  const act = async <T,>(fn: Parameters<typeof preordersCall<T>>[0], ok: (d: T) => string, reload: Parameters<typeof preordersCall>[1] = []) => {
    setBusy(true);
    const r = await preordersCall(fn, reload);
    setBusy(false);
    setErr(r.error ?? "");
    if (r.error) return false;
    setNote(ok(r.data as T));
    await load();
    return true;
  };

  const steps: [string, boolean][] = [
    ["Mở đợt", true],
    ["Khách đặt & cọc", live.length > 0 || rank >= 1],
    ["Xác nhận cọc", live.length > 0 && live.every((o) => o.paid !== "Chờ thanh toán")],
    ["NCC phát hành", rank >= 2],
    ["Nhập kho", rank >= 3],
    ["Báo khách trả nốt", !!c.notifiedAt],
    ["Giao & hoàn tất", rank >= 4],
  ];

  const info = (k: string, v: React.ReactNode) => (
    <div className="flex justify-between gap-3 py-1.5 text-sm"><span className="text-a-muted">{k}</span><span className="text-right font-medium">{v}</span></div>
  );

  return (
    <>
      <PageHead
        back={["Hàng đặt trước", "/dat-truoc"]}
        title={<span className="flex flex-wrap items-center gap-2.5">Đợt {c.code}<Badge>{c.status}</Badge></span>}
        sub={`${c.productName} · mở bởi ${c.createdBy}${c.openedAt ? ` lúc ${c.openedAt}` : ""}`}
        right={
          <>
            {managers && rank >= 0 && rank <= 3 && <Btn icon={Pencil} onClick={() => setEdit(true)}>Sửa</Btn>}
            {managers && c.status === "Đang nhận cọc" && <Btn icon={CirclePause} disabled={busy} onClick={() => act((api) => api.setStatus(c.id, "Chờ phát hành"), () => "Đã đóng nhận cọc. Website ngừng nhận cọc sản phẩm này.", ["products"])}>Đóng nhận cọc</Btn>}
            {managers && c.status === "Chờ phát hành" && <Btn icon={CirclePlay} disabled={busy} onClick={() => act((api) => api.setStatus(c.id, "Đang nhận cọc"), () => "Đã mở lại nhận cọc.", ["products"])}>Mở lại nhận cọc</Btn>}
            {stock && (c.status === "Đang nhận cọc" || c.status === "Chờ phát hành") && <Btn icon={Rocket} disabled={busy} onClick={() => act((api) => api.setStatus(c.id, "Đã phát hành"), () => "Đã ghi nhận nhà cung cấp phát hành.", ["products"])}>NCC đã phát hành</Btn>}
            {stock && rank >= 0 && rank <= 2 && (
              <Btn kind="primary" icon={PackagePlus} disabled={!activeSup.length} onClick={() => { setErr(""); setReceive({ supplierId: activeSup[0]?.id ?? "", storeId: branches.find((b) => b.isDefault)?.id ?? "", qty: String(Math.max(1, c.reserved)), unitCost: String(product?.cost ?? 0), note: "" }); }}>
                Nhập kho
              </Btn>
            )}
            {money && c.status === "Hàng đã về" && <Btn kind="primary" icon={BellRing} disabled={busy} onClick={() => act((api) => api.notify(c.id), (n) => (n ? `Đã báo ${n} khách thanh toán phần còn lại.` : "Không còn khách nào cần báo."), ["orders"])}>Báo khách trả nốt</Btn>}
            {managers && c.status === "Hàng đã về" && <Btn icon={CheckCheck} onClick={() => { setErr(""); setConfirm("complete"); }}>Hoàn tất đợt</Btn>}
            {managers && rank >= 0 && rank <= 3 && <Btn kind="danger" icon={X} onClick={() => { setErr(""); setConfirm("cancel"); }}>Hủy đợt</Btn>}
          </>
        }
      />
      {err && <span role="alert" className="rounded-md border border-t-bad/40 bg-t-bad/10 px-4 py-2.5 text-sm text-t-bad">{err}</span>}
      {note && !err && <span className="text-sm text-t-ok">{note}</span>}
      {!activeSup.length && stock && rank <= 2 && rank >= 0 && <span className="text-sm text-t-warn">Cần một nhà cung cấp đang hợp tác để nhập kho. <Link href="/nha-cung-cap" className="text-a-link underline">Thêm nhà cung cấp</Link></span>}
      {c.status !== "Đã hủy" && (
        <Card pad="p-4">
          <div className="flex items-center overflow-x-auto pb-1">
            {steps.map(([s, done], i) => (
              <div key={s} className={cx("flex items-center", i > 0 && "flex-1")}>
                {i > 0 && <div className={cx("mx-2 h-0.5 min-w-3 flex-1", done ? "bg-t-ok" : "bg-a-line")} />}
                <div className="flex items-center gap-2">
                  <span className={cx("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", done ? "bg-t-ok text-white" : "bg-a-hover text-a-muted")}>{done ? <Check size={14} /> : i + 1}</span>
                  <span className={cx("hidden whitespace-nowrap text-[13px] lg:inline", done ? "font-semibold" : "text-a-muted")}>{s}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card title={`Khách đã đặt (${live.length} đơn · ${c.reserved} sản phẩm)`}>
          <Table
            minWidth={980}
            rows={c.orders}
            empty="Chưa có khách đặt cọc."
            cols={[
              { h: "Đơn", w: "90px", r: (o) => <Link href={`/don-hang/${o.code}`} className="font-semibold text-a-link">{o.code}</Link> },
              { h: "Khách hàng", r: (o) => <div className="flex min-w-0 flex-col text-[13px]"><span className="font-medium">{o.customer.name}</span><span className="text-a-muted">{o.customer.phone}</span></div> },
              { h: "SL", w: "40px", align: "center", r: (o) => o.qty },
              { h: "Đã nhận", w: "110px", align: "right", r: (o) => <span className="text-t-ok">{vnd(o.received)}</span> },
              { h: "Còn lại", w: "110px", align: "right", r: (o) => (o.remaining ? <b>{vnd(o.remaining)}</b> : "—") },
              { h: "Thanh toán", w: "140px", r: (o) => <div className="flex flex-col items-start gap-1"><Badge>{o.paid}</Badge>{o.notified && <span className="text-[12px] text-a-muted">Đã báo hàng về</span>}</div> },
              { h: "Giao hàng", w: "120px", r: (o) => <Badge>{o.ship}</Badge> },
              {
                h: "", w: "190px", r: (o) => money && o.ship !== "Đã hủy" && o.ship !== "Đã giao hàng" ? (
                  <div className="flex justify-end gap-1">
                    {o.paid === "Chờ thanh toán" && <Btn kind="quiet" icon={Wallet} disabled={busy} onClick={() => act((api) => api.confirmDeposit(c.id, o.code), () => `Đã xác nhận cọc đơn ${o.code}.`, ["orders"])}>Xác nhận cọc</Btn>}
                    <Btn kind="quiet" icon={X} title="Hủy cọc" onClick={() => { setErr(""); setCancelOrder({ o, reason: "" }); }} />
                  </div>
                ) : null,
              },
            ]}
          />
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          <Card title="Thông tin đợt">
            <div className="flex items-center gap-3"><Thumb s={52} src={c.image} /><div className="flex min-w-0 flex-col"><span className="font-medium">{c.productName}</span><span className="text-[13px] text-a-muted">{c.sku}{c.price ? ` · giá ${vnd(c.price)}` : ""}</span></div></div>
            <div className="flex flex-col divide-y divide-a-line">
              {info("Tiền cọc / sản phẩm", vnd(c.deposit))}
              {info("Số suất", c.slots ? `${c.reserved}/${c.slots}${c.remainingSlots === 0 ? " (hết suất)" : ` · còn ${c.remainingSlots}`}` : `${c.reserved} (không giới hạn)`)}
              {info("Dự kiến hàng về", dmy(c.expectedAt))}
              {c.releasedAt && info("NCC phát hành", c.releasedAt)}
              {c.arrivedAt && info("Hàng về kho", `${c.arrivedAt}${c.receiveSlip ? ` · ${c.receiveSlip}` : ""}`)}
              {c.notifiedAt && info("Đã báo khách", c.notifiedAt)}
              {c.completedAt && info("Hoàn tất", c.completedAt)}
            </div>
          </Card>
          <Card title="Tiền">
            <div className="flex flex-col divide-y divide-a-line">
              {info("Đã nhận (cọc + trả nốt)", <span className="text-t-ok">{vnd(c.depositReceived)}</span>)}
              {info("Còn phải thu", vnd(c.remainingDue))}
            </div>
          </Card>
          <Card title="Chính sách hủy cọc">
            <span className="text-sm">Hoàn <b>{c.cancelPolicy.refundPercent}%</b> tiền đã nhận khi hủy trước lúc giao.</span>
            {c.cancelPolicy.note && <span className="text-[13px] text-a-muted">{c.cancelPolicy.note}</span>}
            {c.note && <span className="text-[13px] text-a-muted">Ghi chú: {c.note}</span>}
          </Card>
        </div>
      </div>

      {edit && <PreorderForm edit={c} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); setNote("Đã lưu đợt đặt trước."); load(); }} />}

      <Modal
        open={!!receive}
        title="Nhập hàng đặt trước vào kho"
        onClose={() => setReceive(null)}
        footer={<><Btn onClick={() => setReceive(null)}>Hủy</Btn><Btn kind="primary" disabled={busy || !receive || !(+receive.qty > 0) || !receive.supplierId} onClick={async () => {
          if (!receive) return;
          const ok = await act((api) => api.receive(c.id, { supplierId: receive.supplierId, storeId: receive.storeId || undefined, qty: +receive.qty, unitCost: +receive.unitCost || 0, note: receive.note.trim() || undefined }), (r) => `Đã nhập kho (phiếu ${r.slip}). Bấm "Báo khách trả nốt" để thông báo khách.`, ["products", "moves", "suppliers"]);
          if (ok) setReceive(null);
        }}>Tạo phiếu nhập</Btn></>}
      >
        {receive && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Nhà cung cấp">
                <select value={receive.supplierId} onChange={(e) => setReceive({ ...receive, supplierId: e.target.value })} className={inputCls}>
                  {activeSup.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
                </select>
              </Field>
              {branches.length > 0 && (
                <Field label="Nhập về chi nhánh">
                  <select value={receive.storeId} onChange={(e) => setReceive({ ...receive, storeId: e.target.value })} className={inputCls}>
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}{b.isDefault ? " (mặc định)" : ""}</option>)}
                  </select>
                </Field>
              )}
              <Field label={`Số lượng (khách đã đặt ${c.reserved})`}><input type="number" min={1} value={receive.qty} onChange={(e) => setReceive({ ...receive, qty: e.target.value })} className={inputCls} /></Field>
              <Field label="Giá nhập / sản phẩm"><input type="number" min={0} value={receive.unitCost} onChange={(e) => setReceive({ ...receive, unitCost: e.target.value })} className={inputCls} /></Field>
            </div>
            <Field label="Ghi chú"><input value={receive.note} onChange={(e) => setReceive({ ...receive, note: e.target.value })} className={inputCls} /></Field>
            <span className="text-[13px] text-a-muted">Tạo phiếu nhập PN, cộng tồn chi nhánh, đợt chuyển sang &quot;Hàng đã về&quot; và website bán theo tồn kho.</span>
            {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
          </>
        )}
      </Modal>

      <Modal
        open={!!cancelOrder}
        title={cancelOrder ? `Hủy cọc đơn ${cancelOrder.o.code}` : ""}
        onClose={() => setCancelOrder(null)}
        footer={<><Btn onClick={() => setCancelOrder(null)}>Không hủy</Btn><Btn kind="danger" disabled={busy || !cancelOrder?.reason.trim()} onClick={async () => {
          if (!cancelOrder) return;
          const ok = await act((api) => api.cancelOrder(c.id, cancelOrder.o.code, cancelOrder.reason.trim()), (n) => (n ? `Đã hủy đơn ${cancelOrder.o.code}, hoàn ${vnd(n)}.` : `Đã hủy đơn ${cancelOrder.o.code}, không hoàn cọc theo chính sách.`), ["orders", "products", "moves"]);
          if (ok) setCancelOrder(null);
        }}>Hủy đơn & xử lý cọc</Btn></>}
      >
        {cancelOrder && (
          <>
            <span className="text-sm">
              Đơn bị hủy và trả suất. Khách đã trả <b>{vnd(cancelOrder.o.received)}</b>; theo chính sách hoàn <b>{c.cancelPolicy.refundPercent}%</b> → hoàn{" "}
              <b>{vnd(Math.round((cancelOrder.o.received * c.cancelPolicy.refundPercent) / 100))}</b>. Không hoàn tác được.
            </span>
            <Field label="Lý do hủy"><input value={cancelOrder.reason} onChange={(e) => setCancelOrder({ ...cancelOrder, reason: e.target.value })} className={inputCls} /></Field>
            {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
          </>
        )}
      </Modal>

      <Modal
        open={!!confirm}
        title={confirm === "complete" ? "Hoàn tất đợt đặt trước" : "Hủy đợt đặt trước"}
        onClose={() => setConfirm(null)}
        footer={<><Btn onClick={() => setConfirm(null)}>Đóng</Btn><Btn kind={confirm === "cancel" ? "danger" : "primary"} disabled={busy} onClick={async () => {
          const ok = confirm === "complete"
            ? await act((api) => api.complete(c.id), () => "Đã hoàn tất đợt. Sản phẩm thôi là hàng đặt trước.", ["products"])
            : await act((api) => api.cancel(c.id), () => "Đã hủy đợt. Sản phẩm thôi là hàng đặt trước.", ["products"]);
          if (ok) setConfirm(null);
        }}>{confirm === "complete" ? "Hoàn tất" : "Hủy đợt"}</Btn></>}
      >
        <span className="text-sm">
          {confirm === "complete"
            ? "Chỉ hoàn tất khi mọi đơn đã giao hoặc đã hủy. Sản phẩm sẽ bán như hàng thường theo tồn kho."
            : "Chỉ hủy được khi không còn đơn nào chưa hủy. Hãy hủy cọc từng đơn trước. Website ngừng nhận cọc sản phẩm này."}
        </span>
        {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      </Modal>
    </>
  );
}

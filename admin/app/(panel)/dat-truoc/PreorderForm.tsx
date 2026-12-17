"use client";
import { useState } from "react";
import type { Preorder } from "@/lib/data";
import { vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Btn, Field, Modal, inputCls } from "@/components/ui";

type Draft = { sku: string; slots: string; deposit: string; expectedAt: string; refundPercent: string; policyNote: string; note: string };

/** Mở đợt đặt trước mới hoặc sửa đợt đang chạy (owner, manager). */
export function PreorderForm({ edit, onClose, onSaved }: { edit: Preorder | "new"; onClose: () => void; onSaved: (c: Preorder) => void }) {
  const { products, preordersCall } = useAdmin();
  const isNew = edit === "new";
  // Sản phẩm đang bán; ưu tiên hàng chưa về (tồn 0)
  const choices = products.filter((p) => p.status !== "Ngừng bán").sort((a, b) => a.stock - b.stock);
  const [d, setD] = useState<Draft>(() =>
    isNew
      ? { sku: choices[0]?.sku ?? "", slots: "0", deposit: "", expectedAt: "", refundPercent: "0", policyNote: "", note: "" }
      : { sku: edit.sku, slots: String(edit.slots), deposit: String(edit.deposit), expectedAt: edit.expectedAt, refundPercent: String(edit.cancelPolicy.refundPercent), policyNote: edit.cancelPolicy.note, note: edit.note },
  );
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const product = products.find((p) => p.sku === d.sku);
  const price = product ? (product.flashSale && product.flashPrice ? product.flashPrice : product.price) : null;

  const save = async () => {
    setBusy(true);
    const input = {
      sku: isNew ? d.sku : undefined, slots: +d.slots || 0, deposit: +d.deposit, expectedAt: d.expectedAt,
      cancelPolicy: { refundPercent: +d.refundPercent || 0, note: d.policyNote.trim() }, note: d.note.trim(),
    };
    const r = await preordersCall((api) => api.save(input, isNew ? null : edit.id), ["products"]);
    setBusy(false);
    setErr(r.error ?? "");
    if (r.data) onSaved(r.data);
  };

  return (
    <Modal
      open
      title={isNew ? "Mở đợt đặt trước" : `Sửa đợt ${edit.code}`}
      onClose={onClose}
      width={640}
      footer={<><Btn onClick={onClose}>Hủy</Btn><Btn kind="primary" disabled={busy || !d.sku || !(+d.deposit > 0) || !d.expectedAt} onClick={save}>{isNew ? "Mở đợt" : "Lưu"}</Btn></>}
    >
      <Field label="Sản phẩm">
        <select value={d.sku} disabled={!isNew} onChange={(e) => setD({ ...d, sku: e.target.value })} className={inputCls}>
          {(isNew ? choices : products.filter((p) => p.sku === d.sku)).map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.name} (tồn {p.stock})</option>)}
          {!isNew && !product && <option value={d.sku}>{d.sku}</option>}
        </select>
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label={`Tiền cọc / sản phẩm${price ? ` (giá ${vnd(price)})` : ""}`}>
          <input type="number" min={1} value={d.deposit} disabled={!isNew && edit.status !== "Đang nhận cọc"} onChange={(e) => setD({ ...d, deposit: e.target.value })} className={inputCls} />
        </Field>
        <Field label="Số suất (0 = không giới hạn)"><input type="number" min={0} value={d.slots} onChange={(e) => setD({ ...d, slots: e.target.value })} className={inputCls} /></Field>
        <Field label="Dự kiến hàng về"><input type="date" value={d.expectedAt} onChange={(e) => setD({ ...d, expectedAt: e.target.value })} className={inputCls} /></Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
        <Field label="Hoàn cọc khi hủy (%)"><input type="number" min={0} max={100} value={d.refundPercent} onChange={(e) => setD({ ...d, refundPercent: e.target.value })} className={inputCls} /></Field>
        <Field label="Chính sách hủy cọc"><input value={d.policyNote} onChange={(e) => setD({ ...d, policyNote: e.target.value })} className={inputCls} placeholder="VD: Hủy trước khi hàng về được hoàn 50% cọc" /></Field>
      </div>
      <Field label="Ghi chú nội bộ"><input value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} className={inputCls} /></Field>
      <span className="text-[13px] text-a-muted">Mở đợt sẽ bật &quot;Hàng đặt trước&quot; trên website với tiền cọc này. Đơn cọc cũ của sản phẩm (chưa thuộc đợt nào) được gắn vào đợt.</span>
      {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
    </Modal>
  );
}

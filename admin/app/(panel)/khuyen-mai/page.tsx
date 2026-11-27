"use client";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import type { Promo } from "@/lib/data";
import { vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Table, inputCls } from "@/components/ui";

const TYPE_LABEL = { PERCENT: "Giảm %", AMOUNT: "Giảm tiền", FREESHIP: "Miễn phí ship" };
type Draft = Omit<Promo, "value" | "minOrder" | "limit"> & { value: string; minOrder: string; limit: string; isNew?: boolean };

export default function PromosPage() {
  const { promos, setPromos, audit, user } = useAdmin();
  const [edit, setEdit] = useState<Draft | null>(null);
  const readOnly = user?.role === "sales"; // Nhân viên bán hàng chỉ xem
  const save = () => {
    if (!edit) return;
    const { isNew, ...d } = edit;
    const p: Promo = { ...d, code: d.code.trim().toUpperCase(), value: +d.value || 0, minOrder: +d.minOrder || 0, limit: +d.limit || 0 };
    setPromos((l) => (isNew ? [p, ...l] : l.map((x) => (x.code === p.code ? p : x))));
    audit(isNew ? "Thêm khuyến mãi" : "Cập nhật khuyến mãi", "Khuyến mãi", p.code);
    setEdit(null);
  };
  const valueOf = (p: Promo) => (p.type === "PERCENT" ? `${p.value}%` : p.type === "AMOUNT" ? vnd(p.value) : "Freeship");
  return (
    <>
      <PageHead
        title="Khuyến mãi"
        sub={readOnly ? "Bạn chỉ có quyền xem" : `${promos.length} mã giảm giá`}
        right={!readOnly && (
          <Btn kind="primary" icon={Plus} onClick={() => setEdit({ code: "", type: "PERCENT", value: "10", minOrder: "0", used: 0, limit: "0", expires: "31/12/2026", status: "Hoạt động", isNew: true })}>
            Tạo mã
          </Btn>
        )}
      />
      <Card>
        <Table
          minWidth={860}
          rows={promos}
          cols={[
            { h: "Mã", w: "150px", r: (p) => <span className="rounded bg-a-hover px-2 py-1 font-mono text-[13px] font-semibold">{p.code}</span> },
            { h: "Loại", w: "120px", r: (p) => TYPE_LABEL[p.type] },
            { h: "Giá trị", w: "110px", r: (p) => <b>{valueOf(p)}</b> },
            { h: "Đơn tối thiểu", w: "130px", align: "right", r: (p) => vnd(p.minOrder) },
            {
              h: "Đã dùng",
              r: (p) => (
                <div className="flex items-center gap-2">
                  <span className="text-[13px]">{p.used}{p.limit ? ` / ${p.limit}` : " / ∞"}</span>
                  {p.limit > 0 && <div className="h-1.5 w-20 rounded bg-a-hover"><div className="h-1.5 rounded bg-brand" style={{ width: `${Math.min(100, (p.used / p.limit) * 100)}%` }} /></div>}
                </div>
              ),
            },
            { h: "Hạn dùng", w: "110px", r: (p) => <span className="text-[13px]">{p.expires}</span> },
            { h: "Trạng thái", w: "120px", r: (p) => <Badge>{p.status}</Badge> },
            { h: "", w: "50px", align: "right", r: (p) => !readOnly && <Btn kind="quiet" icon={Pencil} title="Sửa" onClick={() => setEdit({ ...p, value: String(p.value), minOrder: String(p.minOrder), limit: String(p.limit) })} /> },
          ]}
        />
      </Card>
      <Modal
        open={!!edit}
        title={edit?.isNew ? "Tạo mã giảm giá" : `Sửa mã ${edit?.code}`}
        onClose={() => setEdit(null)}
        footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={!edit?.code.trim() || (!!edit?.isNew && promos.some((p) => p.code === edit.code.trim().toUpperCase()))} onClick={save}>Lưu</Btn></>}
      >
        {edit && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Mã"><input value={edit.code} disabled={!edit.isNew} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })} className={inputCls} /></Field>
            <Field label="Loại">
              <select value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value as Promo["type"] })} className={inputCls}>
                {Object.entries(TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
            <Field label={edit.type === "PERCENT" ? "Giá trị (%)" : "Giá trị (₫)"}><input type="number" disabled={edit.type === "FREESHIP"} value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} className={inputCls} /></Field>
            <Field label="Đơn tối thiểu (₫)"><input type="number" value={edit.minOrder} onChange={(e) => setEdit({ ...edit, minOrder: e.target.value })} className={inputCls} /></Field>
            <Field label="Giới hạn lượt (0 = không giới hạn)"><input type="number" value={edit.limit} onChange={(e) => setEdit({ ...edit, limit: e.target.value })} className={inputCls} /></Field>
            <Field label="Hạn dùng (dd/mm/yyyy)"><input value={edit.expires} onChange={(e) => setEdit({ ...edit, expires: e.target.value })} className={inputCls} /></Field>
            <Field label="Trạng thái">
              <select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Promo["status"] })} className={inputCls}>
                <option>Hoạt động</option><option>Tạm dừng</option><option>Hết hạn</option>
              </select>
            </Field>
          </div>
        )}
      </Modal>
    </>
  );
}

"use client";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { Supplier } from "@/lib/data";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Search, Table, inputCls } from "@/components/ui";

export default function SuppliersPage() {
  const { suppliers, setSuppliers, moves, audit } = useAdmin();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<(Supplier & { isNew?: boolean }) | null>(null);
  const imported = (s: Supplier) => moves.filter((m) => m.type === "Nhập mua" && m.note === s.code).length;
  const rows = suppliers.filter((s) => !q || (s.code + s.name + s.phone).toLowerCase().includes(q.toLowerCase()));
  const save = () => {
    if (!edit) return;
    const { isNew, ...s } = edit;
    setSuppliers((l) => (isNew ? [...l, s] : l.map((x) => (x.id === s.id ? s : x))));
    audit(isNew ? "Thêm nhà cung cấp" : "Cập nhật nhà cung cấp", "Nhà cung cấp", s.name);
    setEdit(null);
  };
  const remove = (s: Supplier) => {
    if (imported(s)) {
      // Đã có phiếu nhập → không xóa, chuyển sang Ngừng hợp tác
      setSuppliers((l) => l.map((x) => (x.id === s.id ? { ...x, status: "Ngừng hợp tác" } : x)));
      audit("Ngừng hợp tác", "Nhà cung cấp", `${s.name} (đã có phiếu nhập)`);
    } else {
      setSuppliers((l) => l.filter((x) => x.id !== s.id));
      audit("Xóa nhà cung cấp", "Nhà cung cấp", s.name);
    }
  };
  const f = (k: keyof Supplier, l: string) => edit && <Field label={l}><input value={String(edit[k] ?? "")} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} className={inputCls} /></Field>;
  return (
    <>
      <PageHead
        title="Nhà cung cấp"
        sub={`${suppliers.length} nhà cung cấp`}
        right={<Btn kind="primary" icon={Plus} onClick={() => setEdit({ id: "ncc" + Date.now(), code: "NCC" + String(suppliers.length + 1).padStart(3, "0"), name: "", contact: "", phone: "", email: "", address: "", status: "Đang hợp tác", isNew: true })}>Thêm nhà cung cấp</Btn>}
      />
      <Card>
        <Search value={q} onChange={setQ} placeholder="Mã, tên, số điện thoại" />
        <Table
          minWidth={900}
          rows={rows}
          cols={[
            { h: "Mã", w: "80px", r: (s) => <span className="font-semibold">{s.code}</span> },
            { h: "Nhà cung cấp", r: (s) => <div className="flex flex-col"><span className="font-medium">{s.name}</span><span className="text-[13px] text-a-muted">{s.address}</span></div> },
            { h: "Liên hệ", w: "180px", r: (s) => <div className="flex flex-col text-[13px]"><span>{s.contact} · {s.phone}</span><span className="text-a-muted">{s.email}</span></div> },
            { h: "Phiếu nhập", w: "90px", align: "center", r: (s) => imported(s) },
            { h: "Trạng thái", w: "130px", r: (s) => <Badge>{s.status}</Badge> },
            { h: "", w: "90px", align: "right", r: (s) => <div className="flex gap-0.5"><Btn kind="quiet" icon={Pencil} title="Sửa" onClick={() => setEdit(s)} /><Btn kind="quiet" icon={Trash2} title="Xóa" className="text-t-bad" onClick={() => remove(s)} /></div> },
          ]}
        />
      </Card>
      <Modal open={!!edit} title={edit?.isNew ? "Thêm nhà cung cấp" : "Sửa nhà cung cấp"} onClose={() => setEdit(null)} width={640} footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={!edit?.name.trim()} onClick={save}>Lưu</Btn></>}>
        {edit && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {f("code", "Mã")}{f("name", "Tên nhà cung cấp")}{f("contact", "Người liên hệ")}{f("phone", "Số điện thoại")}{f("email", "Email")}{f("address", "Địa chỉ")}
            <Field label="Trạng thái">
              <select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Supplier["status"] })} className={inputCls}>
                <option>Đang hợp tác</option><option>Ngừng hợp tác</option>
              </select>
            </Field>
          </div>
        )}
      </Modal>
    </>
  );
}

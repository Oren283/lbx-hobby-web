"use client";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { Supplier } from "@/lib/data";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Search, Table, inputCls } from "@/components/ui";

export default function SuppliersPage() {
  const { suppliers, saveSupplier, deleteSupplier } = useAdmin();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<(Supplier & { isNew?: boolean }) | null>(null);
  const [del, setDel] = useState<Supplier | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const imported = (s: Supplier) => s.importCount ?? 0; // số phiếu nhập, server đếm
  const rows = suppliers.filter((s) => !q || (s.code + s.name + s.phone).toLowerCase().includes(q.toLowerCase()));

  const save = async () => {
    if (!edit) return;
    const { isNew, id, importCount: _ignored, ...s } = edit;
    setBusy(true);
    const e = await saveSupplier(s, isNew ? null : id);
    setBusy(false);
    setErr(e ?? "");
    if (!e) setEdit(null);
  };
  const remove = async (s: Supplier) => {
    setBusy(true);
    const r = await deleteSupplier(s.id); // đã có phiếu nhập → server chuyển "Ngừng hợp tác"
    setBusy(false);
    setErr(r.error ?? "");
    setNote(r.result === "deactivated" ? `${s.name} đã có phiếu nhập nên được chuyển sang “Ngừng hợp tác”.` : "");
    setDel(null);
  };
  const f = (k: "code" | "name" | "contact" | "phone" | "email" | "address", l: string, placeholder?: string) =>
    edit && <Field label={l}><input value={edit[k]} placeholder={placeholder} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} className={inputCls} /></Field>;
  return (
    <>
      <PageHead
        title="Nhà cung cấp"
        sub={`${suppliers.length} nhà cung cấp`}
        right={<Btn kind="primary" icon={Plus} onClick={() => { setErr(""); setEdit({ id: "", code: "", name: "", contact: "", phone: "", email: "", address: "", status: "Đang hợp tác", isNew: true }); }}>Thêm nhà cung cấp</Btn>}
      />
      <Card>
        <Search value={q} onChange={setQ} placeholder="Mã, tên, số điện thoại" />
        {err && !edit && <span role="alert" className="text-sm text-t-bad">{err}</span>}
        {note && <span className="text-sm text-t-warn">{note}</span>}
        <Table
          minWidth={900}
          rows={rows}
          cols={[
            { h: "Mã", w: "80px", r: (s) => <span className="font-semibold">{s.code}</span> },
            { h: "Nhà cung cấp", r: (s) => <div className="flex flex-col"><span className="font-medium">{s.name}</span><span className="text-[13px] text-a-muted">{s.address}</span></div> },
            { h: "Liên hệ", w: "180px", r: (s) => <div className="flex flex-col text-[13px]"><span>{s.contact} · {s.phone}</span><span className="text-a-muted">{s.email}</span></div> },
            { h: "Phiếu nhập", w: "90px", align: "center", r: (s) => imported(s) },
            { h: "Trạng thái", w: "130px", r: (s) => <Badge>{s.status}</Badge> },
            { h: "", w: "90px", align: "right", r: (s) => <div className="flex gap-0.5"><Btn kind="quiet" icon={Pencil} title="Sửa" onClick={() => { setErr(""); setEdit(s); }} /><Btn kind="quiet" icon={Trash2} title="Xóa" className="text-t-bad" onClick={() => setDel(s)} /></div> },
          ]}
        />
      </Card>
      <Modal open={!!edit} title={edit?.isNew ? "Thêm nhà cung cấp" : "Sửa nhà cung cấp"} onClose={() => setEdit(null)} width={640} footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={busy || !edit?.name.trim()} onClick={save}>Lưu</Btn></>}>
        {edit && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {f("code", "Mã", edit.isNew ? "Để trống để tự sinh (NCC…)" : undefined)}{f("name", "Tên nhà cung cấp")}{f("contact", "Người liên hệ")}{f("phone", "Số điện thoại")}{f("email", "Email")}{f("address", "Địa chỉ")}
              <Field label="Trạng thái">
                <select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Supplier["status"] })} className={inputCls}>
                  <option>Đang hợp tác</option><option>Ngừng hợp tác</option>
                </select>
              </Field>
            </div>
            {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
          </>
        )}
      </Modal>
      <Modal
        open={!!del}
        title={`Xóa nhà cung cấp “${del?.name ?? ""}”?`}
        onClose={() => setDel(null)}
        width={440}
        footer={<><Btn onClick={() => setDel(null)}>Không</Btn><Btn kind="danger" disabled={busy} onClick={() => del && remove(del)}>Xóa</Btn></>}
      >
        <span className="text-sm text-a-muted">Nhà cung cấp đã có phiếu nhập sẽ được chuyển sang “Ngừng hợp tác” thay vì xóa hẳn.</span>
      </Modal>
    </>
  );
}

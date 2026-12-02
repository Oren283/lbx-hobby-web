"use client";
import { useState } from "react";
import { MapPin, Pencil, Phone, Plus, Trash2 } from "lucide-react";
import type { Store } from "@/lib/data";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, inputCls } from "@/components/ui";

export default function StoresAdmin() {
  const { stores, saveStore, deleteStore } = useAdmin();
  const [edit, setEdit] = useState<(Store & { isNew?: boolean }) | null>(null);
  const [del, setDel] = useState<Store | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!edit) return;
    const { isNew, id, ...s } = edit;
    setBusy(true);
    const e = await saveStore(s, isNew ? null : id);
    setBusy(false);
    setErr(e ?? "");
    if (!e) setEdit(null);
  };
  const remove = async () => {
    if (!del) return;
    setBusy(true);
    const e = await deleteStore(del.id); // còn đơn nhận tại cửa hàng chưa xong → server từ chối (409)
    setBusy(false);
    setErr(e ?? "");
    if (!e) setDel(null);
  };
  const f = (k: "name" | "province" | "address" | "phone" | "mapQuery", l: string, placeholder?: string) =>
    edit && <Field label={l}><input value={edit[k]} placeholder={placeholder} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} className={inputCls} /></Field>;
  return (
    <>
      <PageHead
        title="Cửa hàng"
        sub="Hiển thị ở trang Hệ thống cửa hàng, chân trang và chi tiết sản phẩm"
        right={<Btn kind="primary" icon={Plus} onClick={() => { setErr(""); setEdit({ id: "", name: "", province: "", address: "", phone: "", mapQuery: "", status: "Mở cửa", isNew: true }); }}>Thêm cửa hàng</Btn>}
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {stores.map((s) => (
          <Card key={s.id} title={s.name} right={<Badge>{s.status}</Badge>}>
            <span className="flex gap-2 text-sm text-a-muted"><MapPin size={16} className="mt-0.5 shrink-0" /> {s.address}</span>
            <span className="flex items-center gap-2 text-sm"><Phone size={16} className="text-a-muted" /> {s.phone}</span>
            <div className="flex gap-1">
              <Btn icon={Pencil} onClick={() => { setErr(""); setEdit(s); }}>Sửa</Btn>
              <Btn kind="quiet" icon={Trash2} title="Xóa" className="text-t-bad" onClick={() => { setErr(""); setDel(s); }} />
            </div>
          </Card>
        ))}
      </div>
      <Modal open={!!edit} title={edit?.isNew ? "Thêm cửa hàng" : "Sửa cửa hàng"} onClose={() => setEdit(null)} width={620} footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={busy || !edit?.name.trim()} onClick={save}>Lưu</Btn></>}>
        {edit && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {f("name", "Tên cửa hàng")}{f("province", "Tỉnh thành")}{f("phone", "Số điện thoại")}
              <Field label="Trạng thái">
                <select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Store["status"] })} className={inputCls}>
                  <option>Mở cửa</option><option>Đóng cửa</option>
                </select>
              </Field>
              <div className="sm:col-span-2">{f("address", "Địa chỉ")}</div>
              <div className="sm:col-span-2">{f("mapQuery", "Từ khóa Google Maps", "Để trống sẽ dùng địa chỉ")}</div>
            </div>
            {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
          </>
        )}
      </Modal>
      <Modal
        open={!!del}
        title={`Xóa ${del?.name ?? "cửa hàng"}?`}
        onClose={() => setDel(null)}
        width={440}
        footer={<><Btn onClick={() => setDel(null)}>Không</Btn><Btn kind="danger" disabled={busy} onClick={remove}>Xóa</Btn></>}
      >
        <span className="text-sm text-a-muted">Cửa hàng còn đơn “Nhận tại cửa hàng” chưa hoàn tất sẽ không xóa được; khi đó hãy chuyển sang “Đóng cửa”.</span>
        {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      </Modal>
    </>
  );
}

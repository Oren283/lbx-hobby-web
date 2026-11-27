"use client";
import { useState } from "react";
import { MapPin, Pencil, Phone, Plus } from "lucide-react";
import type { Store } from "@/lib/data";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, inputCls } from "@/components/ui";

export default function StoresAdmin() {
  const { stores, setStores, audit } = useAdmin();
  const [edit, setEdit] = useState<(Store & { isNew?: boolean }) | null>(null);
  const save = () => {
    if (!edit) return;
    const { isNew, ...s } = edit;
    setStores((l) => (isNew ? [...l, s] : l.map((x) => (x.id === s.id ? s : x))));
    audit(isNew ? "Thêm cửa hàng" : "Cập nhật cửa hàng", "Cửa hàng", s.name);
    setEdit(null);
  };
  const f = (k: "name" | "province" | "address" | "phone" | "mapQuery", l: string) =>
    edit && <Field label={l}><input value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} className={inputCls} /></Field>;
  return (
    <>
      <PageHead
        title="Cửa hàng"
        sub="Hiển thị ở trang Hệ thống cửa hàng, chân trang và chi tiết sản phẩm"
        right={<Btn kind="primary" icon={Plus} onClick={() => setEdit({ id: "s" + Date.now(), name: "", province: "", address: "", phone: "", mapQuery: "", status: "Mở cửa", isNew: true })}>Thêm cửa hàng</Btn>}
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {stores.map((s) => (
          <Card key={s.id} title={s.name} right={<Badge>{s.status}</Badge>}>
            <span className="flex gap-2 text-sm text-a-muted"><MapPin size={16} className="mt-0.5 shrink-0" /> {s.address}</span>
            <span className="flex items-center gap-2 text-sm"><Phone size={16} className="text-a-muted" /> {s.phone}</span>
            <Btn icon={Pencil} onClick={() => setEdit(s)} className="self-start">Sửa</Btn>
          </Card>
        ))}
      </div>
      <Modal open={!!edit} title={edit?.isNew ? "Thêm cửa hàng" : "Sửa cửa hàng"} onClose={() => setEdit(null)} width={620} footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={!edit?.name.trim()} onClick={save}>Lưu</Btn></>}>
        {edit && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {f("name", "Tên cửa hàng")}{f("province", "Tỉnh thành")}{f("phone", "Số điện thoại")}
            <Field label="Trạng thái">
              <select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Store["status"] })} className={inputCls}>
                <option>Mở cửa</option><option>Đóng cửa</option>
              </select>
            </Field>
            <div className="sm:col-span-2">{f("address", "Địa chỉ")}</div>
            <div className="sm:col-span-2">{f("mapQuery", "Từ khóa Google Maps")}</div>
          </div>
        )}
      </Modal>
    </>
  );
}

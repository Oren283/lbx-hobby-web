"use client";
import { useState } from "react";
import { Check, Pencil, Plus } from "lucide-react";
import { ROLES, type AdminPage, type Role, type Staff } from "@/lib/data";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Table, inputCls } from "@/components/ui";

const PAGE_LABEL: Record<AdminPage, string> = {
  dashboard: "Tổng quan", orders: "Đơn hàng", products: "Sản phẩm", categories: "Danh mục", inventory: "Kho hàng", suppliers: "Nhà cung cấp",
  news: "Tin tức", customers: "Khách hàng", reviews: "Đánh giá", stores: "Cửa hàng", promos: "Khuyến mãi", staff: "Nhân viên", audit: "Nhật ký", profile: "Hồ sơ",
};

export default function StaffPage() {
  const { staff, setStaff, audit, user } = useAdmin();
  const [edit, setEdit] = useState<(Staff & { isNew?: boolean }) | null>(null);
  const roles = Object.keys(ROLES) as Role[];
  const save = () => {
    if (!edit) return;
    const { isNew, ...s } = edit;
    setStaff((l) => (isNew ? [...l, s] : l.map((x) => (x.id === s.id ? s : x))));
    audit(isNew ? "Thêm nhân viên" : "Cập nhật nhân viên", "Nhân viên", `${s.name} · ${ROLES[s.role].label}${s.active ? "" : " · tạm khóa"}`);
    setEdit(null);
  };
  return (
    <>
      <PageHead
        title="Nhân viên & phân quyền"
        sub="Quyền được kiểm tra ở server cho mọi API, không chỉ ẩn menu"
        right={<Btn kind="primary" icon={Plus} onClick={() => setEdit({ id: "u" + Date.now(), name: "", email: "", phone: "", role: "sales", active: true, isNew: true })}>Thêm nhân viên</Btn>}
      />
      <Card>
        <Table
          minWidth={760}
          rows={staff}
          cols={[
            { h: "Nhân viên", r: (s) => <div className="flex items-center gap-3"><span className="flex size-9 items-center justify-center rounded-full bg-a-hover text-sm font-semibold">{s.name[0]}</span><div className="flex flex-col"><span className="font-medium">{s.name}{s.id === user?.id && " (bạn)"}</span><span className="text-[13px] text-a-muted">{s.email}</span></div></div> },
            { h: "SĐT", w: "130px", r: (s) => s.phone },
            { h: "Vai trò", w: "170px", r: (s) => <Badge tone={s.role === "owner" ? "bad" : "info"}>{ROLES[s.role].label}</Badge> },
            { h: "Trạng thái", w: "120px", r: (s) => <Badge>{s.active ? "Hoạt động" : "Tạm khóa"}</Badge> },
            { h: "", w: "50px", align: "right", r: (s) => <Btn kind="quiet" icon={Pencil} title="Sửa" onClick={() => setEdit(s)} /> },
          ]}
        />
      </Card>
      <Card title="Ma trận phân quyền">
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-a-line text-left text-xs uppercase tracking-[0.04em] text-a-muted">
                <th className="py-2 font-medium">Trang</th>
                {roles.map((r) => <th key={r} className="py-2 text-center font-medium">{ROLES[r].label}</th>)}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(PAGE_LABEL) as AdminPage[]).map((p) => (
                <tr key={p} className="border-b border-a-line">
                  <td className="py-2">{PAGE_LABEL[p]}</td>
                  {roles.map((r) => <td key={r} className="py-2 text-center">{ROLES[r].pages.includes(p) ? <Check size={16} className="inline text-t-ok" /> : <span className="text-a-muted">—</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Modal open={!!edit} title={edit?.isNew ? "Thêm nhân viên" : "Sửa nhân viên"} onClose={() => setEdit(null)} footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={!edit?.name.trim() || !edit?.email.trim()} onClick={save}>Lưu</Btn></>}>
        {edit && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Họ tên"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={inputCls} /></Field>
            <Field label="Email đăng nhập"><input value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} className={inputCls} /></Field>
            <Field label="Số điện thoại"><input value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} className={inputCls} /></Field>
            <Field label="Vai trò">
              <select value={edit.role} disabled={edit.id === user?.id} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })} className={inputCls}>
                {roles.map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}
              </select>
            </Field>
            <Field label="Trạng thái">
              <select value={edit.active ? "1" : "0"} disabled={edit.id === user?.id} onChange={(e) => setEdit({ ...edit, active: e.target.value === "1" })} className={inputCls}>
                <option value="1">Hoạt động</option><option value="0">Tạm khóa</option>
              </select>
            </Field>
          </div>
        )}
      </Modal>
    </>
  );
}

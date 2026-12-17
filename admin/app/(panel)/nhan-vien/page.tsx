"use client";
import { useState } from "react";
import { Check, KeyRound, Lock, LockOpen, Pencil, Plus } from "lucide-react";
import { ROLES, type AdminPage, type Role, type Staff } from "@/lib/data";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Table, inputCls } from "@/components/ui";

const PAGE_LABEL: Record<AdminPage, string> = {
  dashboard: "Tổng quan", orders: "Đơn hàng", products: "Sản phẩm", categories: "Danh mục", inventory: "Kho hàng", suppliers: "Nhà cung cấp",
  news: "Tin tức", customers: "Khách hàng", reviews: "Đánh giá", stores: "Cửa hàng", promos: "Khuyến mãi", staff: "Nhân viên", audit: "Nhật ký", chatbot: "Chatbot AI",
  payments: "Thanh toán", preorders: "Hàng đặt trước", branchStock: "Tồn chi nhánh", profile: "Hồ sơ",
};

export default function StaffPage() {
  const { staff, saveStaff, resetStaffPassword, user } = useAdmin();
  const [edit, setEdit] = useState<(Staff & { isNew?: boolean; password?: string }) | null>(null);
  const [reset, setReset] = useState<{ s: Staff; password: string } | null>(null);
  const [lock, setLock] = useState<Staff | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const roles = Object.keys(ROLES) as Role[];
  // Server ghi nhật ký và kiểm tra: không tự khóa / tự đổi vai trò, luôn còn ít nhất một Chủ shop
  const save = async () => {
    if (!edit) return;
    const { isNew, id, password, ...s } = edit;
    if (isNew && (password ?? "").length < 8) return setErr("Mật khẩu tối thiểu 8 ký tự.");
    setBusy(true);
    const e = await saveStaff(isNew ? { ...s, password } : s, isNew ? null : id);
    setBusy(false);
    setErr(e ?? "");
    if (!e) setEdit(null);
  };
  const doReset = async () => {
    if (!reset) return;
    if (reset.password.length < 8) return setErr("Mật khẩu tối thiểu 8 ký tự.");
    setBusy(true);
    const e = await resetStaffPassword(reset.s.id, reset.password);
    setBusy(false);
    setErr(e ?? "");
    if (e) return;
    setNote(`Đã đặt lại mật khẩu cho ${reset.s.name}. Các phiên đăng nhập cũ của họ đã bị đăng xuất.`);
    setReset(null);
  };
  // Chủ shop toàn quyền; Quản lý chỉ khóa / mở khóa nhân viên cấp dưới (server cũng chặn)
  const isOwner = user?.role === "owner";
  const canLock = (s: Staff) => s.id !== user?.id && (isOwner || (s.role !== "owner" && s.role !== "manager"));
  const doLock = async () => {
    if (!lock) return;
    setBusy(true);
    const e = await saveStaff({ ...lock, active: !lock.active }, lock.id);
    setBusy(false);
    setErr(e ?? "");
    if (e) return;
    setNote(lock.active ? `Đã khóa tài khoản ${lock.name}.` : `Đã mở khóa tài khoản ${lock.name}.`);
    setLock(null);
  };
  return (
    <>
      <PageHead
        title="Nhân viên & phân quyền"
        sub="Quyền được kiểm tra ở server cho mọi API, không chỉ ẩn menu"
        right={isOwner && <Btn kind="primary" icon={Plus} onClick={() => { setErr(""); setEdit({ id: "", name: "", email: "", phone: "", role: "sales", active: true, isNew: true, password: "" }); }}>Thêm nhân viên</Btn>}
      />
      <Card>
        {note && <span className="text-sm text-t-ok">{note}</span>}
        <Table
          minWidth={760}
          rows={staff}
          cols={[
            { h: "Nhân viên", r: (s) => <div className="flex items-center gap-3"><span className="flex size-9 items-center justify-center rounded-full bg-a-hover text-sm font-semibold">{s.name[0]}</span><div className="flex flex-col"><span className="font-medium">{s.name}{s.id === user?.id && " (bạn)"}</span><span className="text-[13px] text-a-muted">{s.email}</span></div></div> },
            { h: "SĐT", w: "130px", r: (s) => s.phone },
            { h: "Vai trò", w: "170px", r: (s) => <Badge tone={s.role === "owner" ? "bad" : "info"}>{ROLES[s.role].label}</Badge> },
            { h: "Trạng thái", w: "120px", r: (s) => <Badge>{s.active ? "Hoạt động" : "Tạm khóa"}</Badge> },
            {
              h: "", w: "130px", align: "right",
              r: (s) => (
                <div className="flex justify-end gap-0.5">
                  {canLock(s) && <Btn kind="quiet" icon={s.active ? Lock : LockOpen} title={s.active ? "Khóa tài khoản" : "Mở khóa tài khoản"} onClick={() => { setErr(""); setNote(""); setLock(s); }} />}
                  {isOwner && <Btn kind="quiet" icon={KeyRound} title="Đặt lại mật khẩu" onClick={() => { setErr(""); setNote(""); setReset({ s, password: "" }); }} />}
                  {isOwner && <Btn kind="quiet" icon={Pencil} title="Sửa" onClick={() => { setErr(""); setEdit(s); }} />}
                </div>
              ),
            },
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
      <Modal open={!!edit} title={edit?.isNew ? "Thêm nhân viên" : "Sửa nhân viên"} onClose={() => setEdit(null)} footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={busy || !edit?.name.trim() || !edit?.email.trim()} onClick={save}>Lưu</Btn></>}>
        {edit && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Họ tên"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={inputCls} /></Field>
            <Field label="Email đăng nhập"><input type="email" value={edit.email} disabled={!edit.isNew} onChange={(e) => setEdit({ ...edit, email: e.target.value })} className={inputCls} /></Field>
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
            {edit.isNew && (
              <Field label="Mật khẩu đăng nhập (tối thiểu 8 ký tự)">
                <input type="password" autoComplete="new-password" value={edit.password ?? ""} onChange={(e) => { setEdit({ ...edit, password: e.target.value }); setErr(""); }} className={inputCls} />
              </Field>
            )}
            {err && <span role="alert" className="text-sm text-t-bad sm:col-span-2">{err}</span>}
          </div>
        )}
      </Modal>
      <Modal
        open={!!lock}
        title={`${lock?.active ? "Khóa" : "Mở khóa"} tài khoản ${lock?.name ?? ""}`}
        onClose={() => setLock(null)}
        width={440}
        footer={<><Btn onClick={() => setLock(null)}>Hủy</Btn><Btn kind={lock?.active ? "danger" : "primary"} disabled={busy} onClick={doLock}>{lock?.active ? "Khóa" : "Mở khóa"}</Btn></>}
      >
        <span className="text-sm text-a-muted">{lock?.active ? "Nhân viên sẽ bị đăng xuất khỏi mọi thiết bị và không đăng nhập được cho tới khi mở khóa." : "Nhân viên sẽ đăng nhập lại được."}</span>
        {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      </Modal>
      <Modal
        open={!!reset}
        title={`Đặt lại mật khẩu cho ${reset?.s.name ?? ""}`}
        onClose={() => setReset(null)}
        width={440}
        footer={<><Btn onClick={() => setReset(null)}>Hủy</Btn><Btn kind="primary" disabled={busy} onClick={doReset}>Đặt lại</Btn></>}
      >
        {reset && (
          <Field label="Mật khẩu mới (tối thiểu 8 ký tự)">
            <input type="password" autoComplete="new-password" value={reset.password} onChange={(e) => { setReset({ ...reset, password: e.target.value }); setErr(""); }} className={inputCls} />
          </Field>
        )}
        <span className="text-sm text-a-muted">Nhân viên sẽ bị đăng xuất khỏi mọi thiết bị và phải đăng nhập lại bằng mật khẩu mới.</span>
        {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      </Modal>
    </>
  );
}

"use client";
import { useState } from "react";
import { RotateCcw, Save } from "lucide-react";
import { ROLES } from "@/lib/data";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, PageHead, Table, inputCls } from "@/components/ui";

export default function ProfilePage() {
  const { user, setStaff, loginAs, auditLog, audit, theme, toggleTheme, reset } = useAdmin();
  const [f, setF] = useState({ name: user?.name ?? "", phone: user?.phone ?? "" });
  const [saved, setSaved] = useState(false);
  if (!user) return null;
  const mine = auditLog.filter((a) => a.by === user.name).slice(0, 20);
  return (
    <>
      <PageHead title="Hồ sơ của tôi" sub={`${user.email} · ${ROLES[user.role].label}`} />
      <div className="grid items-start gap-4 xl:grid-cols-[420px_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <Card title="Thông tin cá nhân">
            <Field label="Họ tên"><input value={f.name} onChange={(e) => { setF({ ...f, name: e.target.value }); setSaved(false); }} className={inputCls} /></Field>
            <Field label="Số điện thoại"><input value={f.phone} onChange={(e) => { setF({ ...f, phone: e.target.value }); setSaved(false); }} className={inputCls} /></Field>
            <Field label="Email"><input value={user.email} disabled className={inputCls} /></Field>
            <div className="flex items-center gap-3">
              <Btn
                kind="primary"
                icon={Save}
                disabled={!f.name.trim()}
                onClick={() => {
                  const next = { ...user, name: f.name.trim(), phone: f.phone.trim() };
                  setStaff((l) => l.map((s) => (s.id === user.id ? next : s)));
                  loginAs(next);
                  audit("Cập nhật hồ sơ", "Tài khoản", user.email);
                  setSaved(true);
                }}
              >
                Lưu thay đổi
              </Btn>
              {saved && <span className="text-sm text-t-ok">Đã lưu.</span>}
            </div>
          </Card>
          <Card title="Giao diện">
            <div className="flex items-center justify-between text-sm">
              <span>Chế độ {theme === "dark" ? "tối" : "sáng"}</span>
              <Btn onClick={toggleTheme}>Chuyển sang {theme === "dark" ? "sáng" : "tối"}</Btn>
            </div>
          </Card>
          {user.role === "owner" && (
            <Card title="Dữ liệu demo">
              <span className="text-sm text-a-muted">Khôi phục dữ liệu mẫu ban đầu (đơn hàng, sản phẩm, kho…) lưu trong trình duyệt.</span>
              <Btn kind="danger" icon={RotateCcw} onClick={reset} className="self-start">Khôi phục dữ liệu mẫu</Btn>
            </Card>
          )}
        </div>
        <Card title="Hoạt động gần đây của tôi">
          <Table
            minWidth={560}
            rows={mine}
            empty="Chưa có hoạt động."
            cols={[
              { h: "Thời gian", w: "130px", r: (a) => <span className="text-[13px] text-a-muted">{a.t}</span> },
              { h: "Hành động", w: "160px", r: (a) => <Badge tone="info">{a.action}</Badge> },
              { h: "Chi tiết", r: (a) => <span className="text-[13px]">{a.detail}</span> },
            ]}
          />
        </Card>
      </div>
    </>
  );
}

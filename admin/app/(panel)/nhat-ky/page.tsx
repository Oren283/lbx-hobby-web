"use client";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, PageHead, Search, Table, downloadCSV, inputCls } from "@/components/ui";

export default function AuditPage() {
  const { auditLog, refreshAuditLog } = useAdmin();
  const [q, setQ] = useState("");
  const [by, setBy] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    refreshAuditLog().then((e) => setErr(e ?? ""));
  }, [refreshAuditLog]);
  const rows = auditLog.filter((a) => (!by || a.by === by) && (!q || (a.action + a.target + a.detail).toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <PageHead
        title="Nhật ký thao tác"
        sub="Mọi thao tác ghi dữ liệu trong admin đều được lưu lại"
        right={<Btn icon={Download} onClick={() => downloadCSV("nhat-ky", ["Thời gian", "Người thực hiện", "Hành động", "Đối tượng", "Chi tiết"], rows.map((a) => [a.t, a.by, a.action, a.target, a.detail]))}>Xuất Excel</Btn>}
      />
      <Card>
        <div className="flex flex-wrap gap-2">
          <Search value={q} onChange={setQ} placeholder="Hành động, đối tượng, chi tiết" />
          <select value={by} onChange={(e) => setBy(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="">Tất cả nhân viên</option>
            {[...new Set(auditLog.map((a) => a.by))].sort().map((n) => <option key={n}>{n}</option>)}
          </select>
        </div>
        {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
        <Table
          minWidth={860}
          rows={rows}
          empty="Chưa có thao tác nào. Thử đổi trạng thái một đơn hàng hoặc sửa sản phẩm."
          cols={[
            { h: "Thời gian", w: "130px", r: (a) => <span className="text-[13px] text-a-muted">{a.t}</span> },
            { h: "Người thực hiện", w: "140px", r: (a) => <span className="font-medium">{a.by}</span> },
            { h: "Hành động", w: "170px", r: (a) => <Badge tone={a.action.startsWith("Xóa") || a.action.startsWith("Hủy") ? "bad" : a.action.startsWith("Thêm") ? "ok" : "info"}>{a.action}</Badge> },
            { h: "Đối tượng", w: "120px", r: (a) => a.target },
            { h: "Chi tiết", r: (a) => <span className="text-[13px]">{a.detail}</span> },
          ]}
        />
      </Card>
    </>
  );
}

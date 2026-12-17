"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { PREORDER_FLOW, type Preorder } from "@/lib/data";
import { vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, PageHead, Search, Stat, Table, Tabs, Thumb } from "@/components/ui";
import { PreorderForm } from "./PreorderForm";

type Tab = "active" | "all" | Preorder["status"];
const ACTIVE: Preorder["status"][] = ["Đang nhận cọc", "Chờ phát hành", "Đã phát hành", "Hàng đã về"];
const dmy = (ymd: string) => ymd.split("-").reverse().join("/");

export default function PreordersPage() {
  const { user, preordersCall } = useAdmin();
  const router = useRouter();
  const managers = user?.role === "owner" || user?.role === "manager";
  const [list, setList] = useState<Preorder[]>([]);
  const [tab, setTab] = useState<Tab>("active");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [form, setForm] = useState(false);

  const load = useCallback(async () => {
    const r = await preordersCall((api) => api.list());
    setErr(r.error ?? "");
    if (r.data) setList(r.data);
  }, [preordersCall]);
  useEffect(() => {
    load();
  }, [load]);

  const rows = list
    .filter((c) => (tab === "all" ? true : tab === "active" ? ACTIVE.includes(c.status) : c.status === tab))
    .filter((c) => !q || (c.code + c.sku + c.productName).toLowerCase().includes(q.toLowerCase()));
  const active = list.filter((c) => ACTIVE.includes(c.status));

  return (
    <>
      <PageHead
        title="Hàng đặt trước"
        sub="Đợt nhận cọc hàng Order: suất, ngày dự kiến về, khách đã cọc và tiền còn phải thu"
        right={managers && <Btn kind="primary" icon={Plus} onClick={() => setForm(true)}>Mở đợt mới</Btn>}
      />
      {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Đợt đang chạy" value={active.length} sub={`${list.filter((c) => c.status === "Đang nhận cọc").length} đang nhận cọc`} />
        <Stat label="Suất đã đặt" value={active.reduce((s, c) => s + c.reserved, 0)} sub={`${active.reduce((s, c) => s + c.orderCount, 0)} đơn`} />
        <Stat label="Tiền cọc đã nhận" value={vnd(active.reduce((s, c) => s + c.depositReceived, 0))} />
        <Stat label="Còn phải thu" value={vnd(active.reduce((s, c) => s + c.remainingDue, 0))} sub="Khi hàng về" />
      </div>
      <Card>
        <Tabs<Tab>
          items={[["active", "Đang chạy", active.length], ...PREORDER_FLOW.map((s) => [s, s, list.filter((c) => c.status === s).length] as [Tab, string, number]), ["Đã hủy", "Đã hủy"], ["all", "Tất cả", list.length]]}
          value={tab}
          onChange={setTab}
        />
        <div className="flex flex-wrap gap-2">
          <Search value={q} onChange={setQ} placeholder="Mã đợt, mã hoặc tên sản phẩm" />
        </div>
        <Table
          minWidth={1040}
          rows={rows}
          onRow={(c) => router.push(`/dat-truoc/${c.id}`)}
          empty="Chưa có đợt đặt trước nào."
          cols={[
            { h: "Đợt", w: "80px", r: (c) => <span className="font-semibold text-a-link">{c.code}</span> },
            { h: "Sản phẩm", r: (c) => <div className="flex items-center gap-3"><Thumb s={40} src={c.image} /><div className="flex min-w-0 flex-col"><span className="truncate font-medium">{c.productName}</span><span className="text-[13px] text-a-muted">{c.sku}</span></div></div> },
            { h: "Cọc / SP", w: "110px", align: "right", r: (c) => vnd(c.deposit) },
            { h: "Suất", w: "90px", align: "center", r: (c) => <span>{c.reserved}{c.slots ? `/${c.slots}` : ""}{c.remainingSlots === 0 && <span className="block text-[12px] text-t-warn">Hết suất</span>}</span> },
            { h: "Dự kiến về", w: "100px", r: (c) => dmy(c.expectedAt) },
            { h: "Đã cọc", w: "120px", align: "right", r: (c) => <span className="text-t-ok">{vnd(c.depositReceived)}</span> },
            { h: "Còn phải thu", w: "120px", align: "right", r: (c) => vnd(c.remainingDue) },
            { h: "Trạng thái", w: "140px", r: (c) => <Badge>{c.status}</Badge> },
          ]}
        />
      </Card>
      {form && <PreorderForm edit="new" onClose={() => setForm(false)} onSaved={(c) => router.push(`/dat-truoc/${c.id}`)} />}
    </>
  );
}

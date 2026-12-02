"use client";
import Link from "next/link";
import { useState } from "react";
import type { CustomerRow, Order } from "@/lib/data";
import { vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Card, Modal, PageHead, Search, Table } from "@/components/ui";

const tierTone = (t: CustomerRow["tier"]) => (t === "VIP" ? "bad" : t === "Thân thiết" ? "info" : "muted");

export default function CustomersPage() {
  // Server gom khách theo SĐT từ đơn hàng + tài khoản đã đăng ký và tính hạng (GET /admin/customers)
  const { customers, getCustomer } = useAdmin();
  const [q, setQ] = useState("");
  const [view, setView] = useState<CustomerRow | null>(null);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [err, setErr] = useState("");
  const rows = customers.filter((c) => !q || (c.name + c.phone + c.email).toLowerCase().includes(q.toLowerCase()));
  const open = async (c: CustomerRow) => {
    setView(c);
    setOrders(null);
    setErr("");
    const r = await getCustomer(c.key);
    if (r.error) setErr(r.error);
    else setOrders(r.customer?.recentOrders ?? []);
  };
  return (
    <>
      <PageHead title="Khách hàng" sub={`${customers.length} khách hàng`} />
      <Card>
        <Search value={q} onChange={setQ} placeholder="Tên, SĐT, email" />
        <Table
          minWidth={820}
          rows={rows}
          onRow={open}
          empty="Chưa có khách hàng."
          cols={[
            {
              h: "Khách hàng",
              r: (c) => (
                <div className="flex items-center gap-3">
                  <span className="flex size-9 items-center justify-center rounded-full bg-a-hover text-sm font-semibold">{c.name[0]}</span>
                  <div className="flex flex-col"><span className="font-medium">{c.name}</span><span className="text-[13px] text-a-muted">{c.email || "—"}</span></div>
                </div>
              ),
            },
            { h: "SĐT", w: "130px", r: (c) => c.phone || "—" },
            { h: "Đơn hàng", w: "90px", align: "center", r: (c) => c.orders },
            { h: "Đã chi", w: "130px", align: "right", r: (c) => <b>{vnd(c.spent)}</b> },
            { h: "Hạng", w: "110px", r: (c) => <Badge tone={tierTone(c.tier)}>{c.tier}</Badge> },
            { h: "Đơn gần nhất", w: "130px", r: (c) => <span className="text-[13px] text-a-muted">{c.lastOrderAt}</span> },
          ]}
        />
      </Card>
      <Modal open={!!view} title={view?.name} onClose={() => setView(null)} width={640}>
        {view && (
          <>
            <span className="flex flex-wrap items-center gap-2 text-sm text-a-muted">
              {view.phone || "Chưa có SĐT"} · {view.email || "Không có email"}
              {view.registered && <Badge tone="info">Có tài khoản</Badge>}
              <Badge tone={tierTone(view.tier)}>{view.tier}</Badge>
            </span>
            {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
            {!orders && !err && <span className="text-sm text-a-muted">Đang tải đơn hàng…</span>}
            {orders?.length === 0 && <span className="text-sm text-a-muted">Khách chưa đặt đơn nào.</span>}
            <div className="flex flex-col">
              {orders?.map((o) => (
                <Link key={o.code} href={`/don-hang/${o.code}`} className="flex items-center gap-3 border-t border-a-line py-2.5 text-sm hover:bg-a-hover">
                  <span className="font-semibold text-a-link">{o.code}</span>
                  <span className="text-a-muted">{o.date}</span>
                  <span className="ml-auto">{vnd(o.total)}</span>
                  <Badge>{o.ship}</Badge>
                </Link>
              ))}
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

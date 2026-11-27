"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Card, Modal, PageHead, Search, Table } from "@/components/ui";

type Customer = { key: string; name: string; phone: string; email: string; orders: number; spent: number; last: string };

export default function CustomersPage() {
  const { orders } = useAdmin();
  const [q, setQ] = useState("");
  const [view, setView] = useState<Customer | null>(null);
  // Gom khách theo SĐT từ đơn hàng (backend: GET /api/admin/customers)
  const customers = useMemo(() => {
    const m = new Map<string, Customer>();
    for (const o of orders) {
      const k = o.customer.phone;
      const c = m.get(k) ?? { key: k, name: o.customer.name, phone: k, email: o.customer.email, orders: 0, spent: 0, last: o.date };
      c.orders++;
      if (o.ship !== "Đã hủy") c.spent += o.total;
      m.set(k, c);
    }
    return [...m.values()].sort((a, b) => b.spent - a.spent);
  }, [orders]);
  const rows = customers.filter((c) => !q || (c.name + c.phone + c.email).toLowerCase().includes(q.toLowerCase()));
  const tier = (s: number) => (s >= 5000000 ? "VIP" : s >= 1000000 ? "Thân thiết" : "Mới");
  return (
    <>
      <PageHead title="Khách hàng" sub={`${customers.length} khách hàng`} />
      <Card>
        <Search value={q} onChange={setQ} placeholder="Tên, SĐT, email" />
        <Table
          minWidth={820}
          rows={rows}
          onRow={setView}
          cols={[
            { h: "Khách hàng", r: (c) => <div className="flex items-center gap-3"><span className="flex size-9 items-center justify-center rounded-full bg-a-hover text-sm font-semibold">{c.name[0]}</span><div className="flex flex-col"><span className="font-medium">{c.name}</span><span className="text-[13px] text-a-muted">{c.email || "—"}</span></div></div> },
            { h: "SĐT", w: "130px", r: (c) => c.phone },
            { h: "Đơn hàng", w: "90px", align: "center", r: (c) => c.orders },
            { h: "Đã chi", w: "130px", align: "right", r: (c) => <b>{vnd(c.spent)}</b> },
            { h: "Hạng", w: "110px", r: (c) => <Badge tone={tier(c.spent) === "VIP" ? "bad" : tier(c.spent) === "Thân thiết" ? "info" : "muted"}>{tier(c.spent)}</Badge> },
            { h: "Đơn gần nhất", w: "130px", r: (c) => <span className="text-[13px] text-a-muted">{c.last}</span> },
          ]}
        />
      </Card>
      <Modal open={!!view} title={view?.name} onClose={() => setView(null)} width={640}>
        {view && (
          <>
            <span className="text-sm text-a-muted">{view.phone} · {view.email || "Không có email"}</span>
            <div className="flex flex-col">
              {orders.filter((o) => o.customer.phone === view.phone).map((o) => (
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

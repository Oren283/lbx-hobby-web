"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import type { CustomerRow, Order } from "@/lib/data";
import { vnToIso, vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Card, Modal, PageHead, Search, Table, Tabs } from "@/components/ui";

type Tab = "all" | "new" | "guest";
const TABS: Tab[] = ["all", "new", "guest"];
/** Khách đăng ký trong số ngày này được gắn nhãn "Mới đăng ký" (khớp chuông thông báo ở server). */
const NEW_DAYS = 7;
const timeOf = (vn: string) => {
  const iso = vnToIso(vn);
  return iso ? Date.parse(iso) : 0;
};

const tierTone = (t: CustomerRow["tier"]) => (t === "VIP" ? "bad" : t === "Thân thiết" ? "info" : "muted");

function Customers() {
  // Server gom khách theo SĐT từ đơn hàng + tài khoản đã đăng ký và tính hạng (GET /admin/customers)
  const { customers, getCustomer, refreshCustomers } = useAdmin();
  const sp = useSearchParams();
  const router = useRouter();
  const tabParam = sp.get("tab") as Tab | null;
  const tab: Tab = tabParam && TABS.includes(tabParam) ? tabParam : "all";
  const setTab = (t: Tab) => router.replace(t === "all" ? "/khach-hang" : `/khach-hang?tab=${t}`, { scroll: false });
  const [q, setQ] = useState("");
  // Mở trang → tải lại để thấy khách vừa đăng ký trên website
  useEffect(() => {
    refreshCustomers();
  }, [refreshCustomers]);
  const recent = (c: CustomerRow) => c.registered && Date.now() - timeOf(c.registeredAt) < NEW_DAYS * 86_400_000;
  const registered = customers.filter((c) => c.registered);
  const inTab = tab === "new" ? [...registered].sort((a, b) => timeOf(b.registeredAt) - timeOf(a.registeredAt)) : tab === "guest" ? customers.filter((c) => !c.registered) : customers;
  const [view, setView] = useState<CustomerRow | null>(null);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [err, setErr] = useState("");
  const rows = inTab.filter((c) => !q || (c.name + c.phone + c.email).toLowerCase().includes(q.toLowerCase()));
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
      <PageHead title="Khách hàng" sub={`${customers.length} khách hàng · ${customers.filter(recent).length} đăng ký trong ${NEW_DAYS} ngày qua`} />
      <Card>
        <Tabs<Tab>
          items={[
            ["all", "Tất cả", customers.length],
            ["new", "Có tài khoản (mới đăng ký trước)", registered.length],
            ["guest", "Khách vãng lai", customers.length - registered.length],
          ]}
          value={tab}
          onChange={setTab}
        />
        <Search value={q} onChange={setQ} placeholder="Tên, SĐT, email" />
        <Table
          minWidth={950}
          rows={rows}
          onRow={open}
          empty="Chưa có khách hàng."
          cols={[
            {
              h: "Khách hàng",
              r: (c) => (
                <div className="flex items-center gap-3">
                  <span className="flex size-9 items-center justify-center rounded-full bg-a-hover text-sm font-semibold">{c.name[0]}</span>
                  <div className="flex flex-col"><span className="flex items-center gap-2 font-medium">{c.name}{recent(c) && <Badge tone="ok">Mới đăng ký</Badge>}</span><span className="text-[13px] text-a-muted">{c.email || "—"}</span></div>
                </div>
              ),
            },
            { h: "SĐT", w: "130px", r: (c) => c.phone || "—" },
            { h: "Đơn hàng", w: "90px", align: "center", r: (c) => c.orders },
            { h: "Đã chi", w: "130px", align: "right", r: (c) => <b>{vnd(c.spent)}</b> },
            { h: "Hạng", w: "110px", r: (c) => <Badge tone={tierTone(c.tier)}>{c.tier}</Badge> },
            { h: "Ngày đăng ký", w: "130px", r: (c) => <span className="text-[13px] text-a-muted">{c.registered ? c.registeredAt : "Vãng lai"}</span> },
            { h: "Đơn gần nhất", w: "130px", r: (c) => <span className="text-[13px] text-a-muted">{c.lastOrderAt}</span> },
          ]}
        />
      </Card>
      <Modal open={!!view} title={view?.name} onClose={() => setView(null)} width={640}>
        {view && (
          <>
            <span className="flex flex-wrap items-center gap-2 text-sm text-a-muted">
              {view.phone || "Chưa có SĐT"} · {view.email || "Không có email"}
              {view.registered && <Badge tone="info">Có tài khoản từ {view.registeredAt}</Badge>}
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

export default function CustomersPage() {
  // useSearchParams cần Suspense khi build (giống trang Đơn hàng)
  return (
    <Suspense>
      <Customers />
    </Suspense>
  );
}

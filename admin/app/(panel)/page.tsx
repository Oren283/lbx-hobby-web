"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Card, PageHead, Stat, Table, Thumb } from "@/components/ui";

/** "2026-11-23" → "23/11" */
const dm = (ymd: string) => ymd.slice(8, 10) + "/" + ymd.slice(5, 7);

export default function Dashboard() {
  const { dashboard: d, refreshDashboard } = useAdmin();
  const router = useRouter();
  // Số liệu do server tính (GET /admin/dashboard); tải lại mỗi khi mở trang
  useEffect(() => {
    refreshDashboard();
  }, [refreshDashboard]);
  if (!d) return <PageHead title="Tổng quan" sub="Đang tải số liệu…" />;

  const days = d.revenue14d;
  const max = Math.max(1, ...days.map((x) => x.revenue));
  const total14 = days.reduce((s, x) => s + x.revenue, 0);
  const ticks = [days[0], days[Math.floor(days.length / 2)], days.at(-1)].filter((x): x is (typeof days)[number] => !!x);
  return (
    <>
      <PageHead title="Tổng quan" sub={`Số liệu ngày ${d.date.split("-").reverse().join("/")}`} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Doanh thu hôm nay" value={vnd(d.today.revenue)} sub={`${d.today.orders} đơn`} />
        <Stat label="Chờ xác nhận" value={d.pending} sub="Cần xử lý" href="/don-hang?tab=Chờ xác nhận" />
        <Stat label="Đang giao" value={d.shipping} sub="Đơn vận chuyển" href="/don-hang?tab=Đang giao" />
        <Stat label="Sắp hết / hết hàng" value={d.lowStock} sub="Sản phẩm" href="/kho-hang" />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card title="Doanh thu 14 ngày" right={<span className="text-[13px] text-a-muted">tổng đơn hợp lệ {vnd(total14)}</span>}>
          <div className="flex h-[200px] items-end gap-1.5">
            {days.map((x, i) => (
              <div key={x.date} title={`${dm(x.date)}: ${vnd(x.revenue)} · ${x.orders} đơn`} className="flex h-full flex-1 flex-col justify-end">
                <div className={i === days.length - 1 ? "rounded-t-[3px] bg-brand" : "rounded-t-[3px] bg-a-hover"} style={{ height: `${Math.max(x.revenue ? 2 : 0, (x.revenue / max) * 100)}%` }} />
              </div>
            ))}
          </div>
          <div className="flex justify-between text-xs text-a-muted">{ticks.map((x) => <span key={x.date}>{dm(x.date)}</span>)}</div>
        </Card>
        <Card title="Tồn kho thấp" right={<Link href="/kho-hang" className="text-[13px] font-medium text-a-link">Xem tất cả</Link>}>
          {d.lowStockItems.length === 0 && <span className="text-sm text-a-muted">Không có sản phẩm nào sắp hết.</span>}
          {d.lowStockItems.map((p) => (
            <div key={p.sku} className="flex items-center gap-2.5">
              <Thumb s={36} src={p.image} />
              <span className="min-w-0 flex-1 truncate text-[13px]">{p.name}</span>
              <Badge tone={p.stock ? "warn" : "bad"}>{p.stock ? `Còn ${p.stock}` : "Hết hàng"}</Badge>
            </div>
          ))}
          {d.lowStock > d.lowStockItems.length && <span className="text-xs text-a-muted">và {d.lowStock - d.lowStockItems.length} sản phẩm khác</span>}
        </Card>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card title="Đơn mới nhất" right={<Link href="/don-hang" className="text-[13px] font-medium text-a-link">Xem tất cả</Link>}>
          <Table
            minWidth={760}
            rows={d.recentOrders}
            onRow={(o) => router.push(`/don-hang/${o.code}`)}
            empty="Chưa có đơn hàng."
            cols={[
              { h: "Đơn", w: "110px", r: (o) => <span className="font-semibold text-a-link">{o.code}</span> },
              { h: "Khách", r: (o) => o.customer.name },
              { h: "Tổng", w: "120px", align: "right", r: (o) => vnd(o.total) },
              { h: "Thanh toán", w: "140px", r: (o) => <Badge>{o.paid}</Badge> },
              { h: "Vận chuyển", w: "130px", r: (o) => <Badge>{o.ship}</Badge> },
            ]}
          />
        </Card>
        <Card title="Bán chạy 14 ngày">
          {d.topProducts.length === 0 && <span className="text-sm text-a-muted">Chưa có đơn hàng trong 14 ngày.</span>}
          {d.topProducts.map((p, i) => (
            <div key={p.sku} className="flex items-center gap-2.5">
              <span className="w-5 text-center text-[13px] font-semibold text-a-muted">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-[13px]">{p.name}</span>
              <span className="text-[13px] text-a-muted">{p.sold} sp</span>
              <span className="w-[100px] text-right text-[13px] font-medium">{vnd(p.revenue)}</span>
            </div>
          ))}
        </Card>
      </div>
    </>
  );
}

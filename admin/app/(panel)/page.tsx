"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Card, PageHead, Stat, Table, Thumb } from "@/components/ui";

const DAYS = [4.2, 6.1, 3.8, 7.4, 5.2, 8.9, 6.6, 4.9, 9.8, 7.1, 5.6, 10.4, 8.2, 11.9];

export default function Dashboard() {
  const { orders, products } = useAdmin();
  const router = useRouter();
  const today = orders.filter((o) => o.date.startsWith(orders[0]?.date.slice(0, 10) ?? ""));
  const low = products.filter((p) => p.status !== "Ẩn" && p.stock <= p.minStock);
  const max = Math.max(...DAYS);
  const revenue = orders.filter((o) => o.ship !== "Đã hủy").reduce((s, o) => s + o.total, 0);
  return (
    <>
      <PageHead title="Tổng quan" sub={`Số liệu đến ${orders[0]?.date ?? ""}`} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Doanh thu hôm nay" value={vnd(today.filter((o) => o.ship !== "Đã hủy").reduce((s, o) => s + o.total, 0))} sub={`${today.length} đơn`} />
        <Stat label="Chờ xác nhận" value={orders.filter((o) => o.ship === "Chờ xác nhận").length} sub="Cần xử lý" href="/don-hang?tab=Chờ xác nhận" />
        <Stat label="Đang giao" value={orders.filter((o) => o.ship === "Đang giao").length} sub="Đơn vận chuyển" href="/don-hang?tab=Đang giao" />
        <Stat label="Sắp hết / hết hàng" value={low.length} sub="Sản phẩm" href="/kho-hang" />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card title="Doanh thu 14 ngày" right={<span className="text-[13px] text-a-muted">triệu ₫ · tổng đơn hợp lệ {vnd(revenue)}</span>}>
          <div className="flex h-[200px] items-end gap-1.5">
            {DAYS.map((d, i) => (
              <div key={i} title={`${d} triệu`} className="flex h-full flex-1 flex-col justify-end">
                <div className={i === DAYS.length - 1 ? "rounded-t-[3px] bg-brand" : "rounded-t-[3px] bg-a-hover"} style={{ height: `${(d / max) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="flex justify-between text-xs text-a-muted"><span>10/11</span><span>17/11</span><span>23/11</span></div>
        </Card>
        <Card title="Tồn kho thấp" right={<Link href="/kho-hang" className="text-[13px] font-medium text-a-link">Xem tất cả</Link>}>
          {low.length === 0 && <span className="text-sm text-a-muted">Không có sản phẩm nào sắp hết.</span>}
          {low.map((p) => (
            <div key={p.sku} className="flex items-center gap-2.5">
              <Thumb s={36} />
              <span className="min-w-0 flex-1 truncate text-[13px]">{p.name}</span>
              <Badge tone={p.stock ? "warn" : "bad"}>{p.stock ? `Còn ${p.stock}` : "Hết hàng"}</Badge>
            </div>
          ))}
        </Card>
      </div>
      <Card title="Đơn mới nhất" right={<Link href="/don-hang" className="text-[13px] font-medium text-a-link">Xem tất cả</Link>}>
        <Table
          minWidth={760}
          rows={orders.slice(0, 5)}
          onRow={(o) => router.push(`/don-hang/${o.code}`)}
          cols={[
            { h: "Đơn", w: "110px", r: (o) => <span className="font-semibold text-a-link">{o.code}</span> },
            { h: "Khách", r: (o) => o.customer.name },
            { h: "Tổng", w: "120px", align: "right", r: (o) => vnd(o.total) },
            { h: "Thanh toán", w: "140px", r: (o) => <Badge>{o.paid}</Badge> },
            { h: "Vận chuyển", w: "130px", r: (o) => <Badge>{o.ship}</Badge> },
          ]}
        />
      </Card>
    </>
  );
}

"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Download } from "lucide-react";
import { METHOD_LABEL, PAY_STATUS, PAYMENT_LABEL, SHIP_FLOW } from "@/lib/data";
import { vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, PageHead, Search, Table, Tabs, downloadCSV, inputCls } from "@/components/ui";

function Orders() {
  const { orders } = useAdmin();
  const router = useRouter();
  const sp = useSearchParams();
  const [tab, setTab] = useState(sp.get("tab") ?? "all");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [pay, setPay] = useState("");
  const count = (s: string) => orders.filter((o) => o.ship === s).length;
  const rows = orders.filter(
    (o) => (tab === "all" || o.ship === tab) && (!pay || o.paid === pay) && (!q || (o.code + o.customer.name + o.customer.phone).toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <>
      <PageHead
        title="Đơn hàng"
        sub={`${orders.length} đơn · ${count("Chờ xác nhận")} chờ xác nhận`}
        right={
          <Btn
            icon={Download}
            onClick={() =>
              downloadCSV(
                "don-hang-" + new Date().toISOString().slice(0, 10),
                ["Mã đơn", "Ngày", "Khách hàng", "SĐT", "Email", "Địa chỉ", "Hình thức", "Sản phẩm", "Số lượng", "Khuyến mãi", "Phí ship", "Tổng tiền", "Thanh toán", "TT thanh toán", "Vận chuyển", "Mã vận đơn"],
                rows.map((o) => [o.code, o.date, o.customer.name, o.customer.phone, o.customer.email, o.address, METHOD_LABEL[o.method], o.items.map((x) => `${x.name} x${x.qty}`).join(" | "), o.items.reduce((s, x) => s + x.qty, 0), o.discount, o.fee, o.total, PAYMENT_LABEL[o.payment], o.paid, o.ship, o.track]),
              )
            }
          >
            Xuất Excel
          </Btn>
        }
      />
      <Card>
        <Tabs items={[["all", "Tất cả", orders.length], ...SHIP_FLOW.map((s) => [s, s, count(s)] as [string, string, number])]} value={tab} onChange={setTab} />
        <div className="flex flex-wrap gap-2">
          <Search value={q} onChange={setQ} placeholder="Mã đơn, tên, số điện thoại" />
          <select value={pay} onChange={(e) => setPay(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="">Mọi trạng thái thanh toán</option>
            {PAY_STATUS.map((p) => <option key={p}>{p}</option>)}
          </select>
        </div>
        <Table
          minWidth={1060}
          rows={rows}
          onRow={(o) => router.push(`/don-hang/${o.code}`)}
          empty="Không có đơn hàng nào."
          cols={[
            { h: "Đơn hàng", w: "110px", r: (o) => <span className="font-semibold text-a-link">{o.code}</span> },
            { h: "Ngày", w: "130px", r: (o) => <span className="text-[13px] text-a-muted">{o.date}</span> },
            { h: "Khách hàng", r: (o) => <div className="flex flex-col"><span className="font-medium">{o.customer.name}</span><span className="text-[13px] text-a-muted">{o.customer.phone}</span></div> },
            { h: "Giao nhận", w: "150px", r: (o) => <span className="text-[13px]">{o.method === "PICKUP" ? "Nhận tại cửa hàng" : "Ship tận nơi"}</span> },
            { h: "Tổng", w: "120px", align: "right", r: (o) => <span className="font-semibold text-brand">{vnd(o.total)}</span> },
            { h: "Thanh toán", w: "140px", r: (o) => <Badge>{o.paid}</Badge> },
            { h: "Vận chuyển", w: "130px", r: (o) => <Badge>{o.ship}</Badge> },
          ]}
        />
      </Card>
    </>
  );
}

export default function OrdersPage() {
  return (
    <Suspense>
      <Orders />
    </Suspense>
  );
}

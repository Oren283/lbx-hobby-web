"use client";
import Link from "next/link";
import { useState } from "react";
import { SHIP_FLOW } from "@/lib/data";
import { vnd, cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { StatusPill } from "@/components/StatusPill";

export default function MyOrders() {
  const { orders } = useShop();
  const [tab, setTab] = useState<string>("Tất cả");
  const tabs = ["Tất cả", ...SHIP_FLOW];
  const rows = orders.filter((o) => tab === "Tất cả" || o.ship === tab);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-medium text-accent">Đơn hàng của tôi</h1>
      <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cx("-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm", tab === t ? "border-brand font-medium text-ink-900" : "border-transparent text-gray-500")}>
            {t}
          </button>
        ))}
      </div>
      {rows.length === 0 && <p className="py-10 text-center text-sm text-gray-500">Chưa có đơn hàng nào.</p>}
      <div className="flex flex-col gap-3">
        {rows.map((o) => (
          <Link key={o.code} href={`/tai-khoan/don-hang/${o.code}`} className="flex flex-col gap-3 rounded-card p-4 shadow-hairline hover:shadow-ring-brand">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-accent">#{o.code}</span>
              <span className="text-xs text-gray-500">{o.date}</span>
              <span className="ml-auto flex gap-2"><StatusPill s={o.paid} /><StatusPill s={o.ship} /></span>
            </div>
            <span className="line-clamp-1 text-sm text-gray-700">{o.items.map((x) => `${x.name} × ${x.qty}`).join(", ")}</span>
            <span className="text-right text-sm">Tổng tiền: <b className="text-brand">{vnd(o.total)}</b></span>
          </Link>
        ))}
      </div>
    </div>
  );
}

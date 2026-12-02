"use client";
import { useState } from "react";
import { MapPin, Phone } from "lucide-react";
import type { Store } from "@/lib/data";
import { cx } from "@/lib/format";
import { Breadcrumb, inputCls } from "@/components/ui";

export function StoresView({ stores }: { stores: Store[] }) {
  const provinces = [...new Set(stores.map((s) => s.province))];
  const [prov, setProv] = useState("");
  const [sel, setSel] = useState(stores[0]?.id ?? "");
  const list = stores.filter((s) => !prov || s.province === prov);
  const cur = stores.find((s) => s.id === sel) ?? stores[0];
  return (
    <div className="px-3.5 pb-10 pt-4">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Hệ Thống Cửa Hàng" }]} />
      <h1 className="mb-9 mt-7 text-center text-[28px] font-medium text-ink-900 md:text-[32px]">Hệ Thống Cửa Hàng</h1>
      <div className="flex flex-col gap-[18px] tab:flex-row">
        <div className="flex w-full shrink-0 flex-col gap-3 rounded-tile bg-white px-6 py-7 shadow-hairline tab:h-[574px] tab:w-[496px] tab:overflow-y-auto">
          <label className="text-[15px] text-ink-900" htmlFor="prov">Chọn tỉnh thành</label>
          <select id="prov" className={inputCls} value={prov} onChange={(e) => setProv(e.target.value)}>
            <option value="">Tất cả</option>
            {provinces.map((p) => <option key={p}>{p}</option>)}
          </select>
          <div className="mt-3.5 flex flex-col gap-3">
            {list.map((s) => (
              <button key={s.id} onClick={() => setSel(s.id)} className={cx("flex flex-col gap-2.5 rounded-tile px-[18px] py-5 text-left", sel === s.id && "shadow-ring-brand")}>
                <span className="text-lg font-medium leading-none text-ink-900">{s.name}</span>
                <span className="flex gap-1.5 text-[15px] leading-[23px] text-ink-800"><MapPin size={16} className="mt-1 shrink-0 text-gray-400" /> {s.address}</span>
                <span className="flex items-center gap-1.5 text-[15px] font-medium text-ink-900"><Phone size={15} className="text-gray-400" /> {s.phone}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="relative min-h-[420px] flex-1 bg-ph tab:min-h-[574px]">
          {cur && <iframe key={cur.id} title={`Bản đồ ${cur.name}`} src={`https://maps.google.com/maps?q=${encodeURIComponent(cur.mapQuery)}&z=15&output=embed`} className="absolute inset-0 size-full border-0" loading="lazy" />}
        </div>
      </div>
    </div>
  );
}

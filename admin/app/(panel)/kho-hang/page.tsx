"use client";
import { useState } from "react";
import { ClipboardCheck, Download, PackagePlus } from "lucide-react";
import type { StockMove } from "@/lib/data";
import { nowVN, vnd, cx } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Search, Stat, Table, Tabs, Thumb, downloadCSV, inputCls } from "@/components/ui";

type Tab = "stock" | "moves";

export default function InventoryPage() {
  const { products, setProducts, orders, moves, setMoves, suppliers, user, audit } = useAdmin();
  const [tab, setTab] = useState<Tab>("stock");
  const [q, setQ] = useState("");
  const [imp, setImp] = useState<{ supplierId: string; lines: { sku: string; qty: string; unitCost: string }[] } | null>(null);
  const [adj, setAdj] = useState<{ sku: string; actual: string; note: string } | null>(null);
  const activeSup = suppliers.filter((s) => s.status === "Đang hợp tác");

  // Có thể bán = tồn thực tế − đang giữ (đơn Chờ xác nhận / Đang xử lý)
  const held = (sku: string) =>
    orders.filter((o) => o.ship === "Chờ xác nhận" || o.ship === "Đang xử lý").flatMap((o) => o.items).filter((x) => x.sku === sku).reduce((s, x) => s + x.qty, 0);
  const value = products.reduce((s, p) => s + p.stock * p.cost, 0);
  const rows = products.filter((p) => !q || (p.name + p.sku).toLowerCase().includes(q.toLowerCase()));
  const nameOf = (sku: string) => products.find((p) => p.sku === sku)?.name ?? sku;
  const slipNo = (prefix: string) => prefix + String(moves.filter((m) => m.slip.startsWith(prefix)).length + 14).padStart(4, "0");

  const doImport = () => {
    if (!imp) return;
    const slip = slipNo("PN");
    const sup = suppliers.find((s) => s.id === imp.supplierId)!;
    const lines = imp.lines.filter((l) => l.sku && +l.qty > 0);
    const add: StockMove[] = lines.map((l, i) => ({ id: `${Date.now()}-${i}`, slip, t: nowVN(), dir: "IN", type: "Nhập mua", sku: l.sku, qty: +l.qty, unitCost: +l.unitCost || 0, note: sup.code, by: user?.name ?? "" }));
    setMoves((m) => [...add, ...m]);
    setProducts((ps) => ps.map((p) => { const l = lines.filter((x) => x.sku === p.sku).reduce((s, x) => s + +x.qty, 0); return l ? { ...p, stock: p.stock + l, cost: +(lines.find((x) => x.sku === p.sku)?.unitCost || p.cost) } : p; }));
    audit("Nhập kho", "Kho hàng", `${slip} · ${sup.name} · ${lines.length} dòng`);
    setImp(null);
    setTab("moves");
  };
  const doAdjust = () => {
    if (!adj) return;
    const p = products.find((x) => x.sku === adj.sku)!;
    const diff = +adj.actual - p.stock;
    if (diff !== 0) {
      const slip = slipNo("KK");
      setMoves((m) => [{ id: String(Date.now()), slip, t: nowVN(), dir: "ADJ", type: "Kiểm kho", sku: p.sku, qty: diff, unitCost: p.cost, note: adj.note || "Kiểm kê", by: user?.name ?? "" }, ...m]);
      setProducts((ps) => ps.map((x) => (x.sku === p.sku ? { ...x, stock: +adj.actual } : x)));
      audit("Kiểm kho", "Kho hàng", `${slip} · ${p.sku}: ${p.stock} → ${adj.actual}`);
    }
    setAdj(null);
  };

  return (
    <>
      <PageHead
        title="Kho hàng"
        sub="Tồn kho, phiếu nhập / xuất / kiểm kho"
        right={
          <>
            <Btn icon={ClipboardCheck} onClick={() => setAdj({ sku: products[0].sku, actual: String(products[0].stock), note: "" })}>Kiểm kho</Btn>
            <Btn kind="primary" icon={PackagePlus} disabled={!activeSup.length} onClick={() => setImp({ supplierId: activeSup[0]?.id ?? "", lines: [{ sku: products[0].sku, qty: "1", unitCost: String(products[0].cost) }] })}>
              Nhập hàng
            </Btn>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label="Giá trị tồn kho (giá vốn)" value={vnd(value)} sub={`${products.reduce((s, p) => s + p.stock, 0)} sản phẩm`} />
        <Stat label="Sắp hết" value={products.filter((p) => p.stock > 0 && p.stock <= p.minStock).length} sub="≤ tồn tối thiểu" />
        <Stat label="Hết hàng" value={products.filter((p) => p.stock === 0).length} sub="Cần nhập thêm" />
      </div>
      <Card>
        <Tabs<Tab> items={[["stock", "Tồn kho", products.length], ["moves", "Thẻ kho", moves.length]]} value={tab} onChange={setTab} />
        <div className="flex flex-wrap gap-2">
          <Search value={q} onChange={setQ} placeholder="Tên hoặc mã sản phẩm" />
          {tab === "moves" && (
            <Btn icon={Download} className="ml-auto" onClick={() => downloadCSV("the-kho", ["Phiếu", "Thời gian", "Loại", "Mã SP", "Sản phẩm", "SL", "Đơn giá", "Ghi chú", "Người tạo"], moves.map((m) => [m.slip, m.t, m.type, m.sku, nameOf(m.sku), m.qty, m.unitCost, m.note, m.by]))}>
              Xuất Excel
            </Btn>
          )}
        </div>
        {tab === "stock" ? (
          <Table
            minWidth={900}
            rows={rows}
            cols={[
              { h: "Sản phẩm", r: (p) => <div className="flex items-center gap-3"><Thumb s={40} /><div className="flex min-w-0 flex-col"><span className="truncate font-medium">{p.name}</span><span className="text-[13px] text-a-muted">{p.sku}</span></div></div> },
              { h: "Tồn thực tế", w: "100px", align: "center", r: (p) => <b>{p.stock}</b> },
              { h: "Đang giữ", w: "90px", align: "center", r: (p) => <span className="text-a-muted">{held(p.sku)}</span> },
              { h: "Có thể bán", w: "100px", align: "center", r: (p) => { const n = Math.max(0, p.stock - held(p.sku)); return <span className={cx("font-semibold", n === 0 ? "text-t-bad" : n <= p.minStock ? "text-t-warn" : "text-t-ok")}>{n}</span>; } },
              { h: "Giá vốn", w: "110px", align: "right", r: (p) => vnd(p.cost) },
              { h: "Giá trị", w: "130px", align: "right", r: (p) => vnd(p.cost * p.stock) },
            ]}
          />
        ) : (
          <Table
            minWidth={980}
            rows={moves.filter((m) => !q || (m.sku + nameOf(m.sku) + m.slip).toLowerCase().includes(q.toLowerCase()))}
            cols={[
              { h: "Phiếu", w: "90px", r: (m) => <span className="font-semibold text-a-link">{m.slip}</span> },
              { h: "Thời gian", w: "130px", r: (m) => <span className="text-[13px] text-a-muted">{m.t}</span> },
              { h: "Loại", w: "130px", r: (m) => <Badge tone={m.dir === "IN" ? "ok" : m.dir === "OUT" ? "info" : "warn"}>{m.type}</Badge> },
              { h: "Sản phẩm", r: (m) => <span className="line-clamp-1">{nameOf(m.sku)}</span> },
              { h: "SL", w: "60px", align: "center", r: (m) => <b className={m.qty > 0 ? "text-t-ok" : "text-t-bad"}>{m.qty > 0 ? "+" : ""}{m.qty}</b> },
              { h: "Đơn giá", w: "110px", align: "right", r: (m) => vnd(m.unitCost) },
              { h: "Ghi chú", w: "140px", r: (m) => <span className="text-[13px] text-a-muted">{m.note} · {m.by}</span> },
            ]}
          />
        )}
      </Card>

      <Modal open={!!imp} title="Phiếu nhập mua" onClose={() => setImp(null)} width={720} footer={<><Btn onClick={() => setImp(null)}>Hủy</Btn><Btn kind="primary" onClick={doImport} disabled={!imp?.lines.some((l) => +l.qty > 0)}>Tạo phiếu nhập</Btn></>}>
        {imp && (
          <>
            <Field label="Nhà cung cấp (đang hợp tác)">
              <select value={imp.supplierId} onChange={(e) => setImp({ ...imp, supplierId: e.target.value })} className={inputCls}>
                {activeSup.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
              </select>
            </Field>
            {imp.lines.map((l, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_80px_130px] gap-2">
                <select value={l.sku} onChange={(e) => { const lines = [...imp.lines]; lines[i] = { ...l, sku: e.target.value, unitCost: String(products.find((p) => p.sku === e.target.value)?.cost ?? 0) }; setImp({ ...imp, lines }); }} className={inputCls}>
                  {products.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.name}</option>)}
                </select>
                <input type="number" min={1} value={l.qty} onChange={(e) => { const lines = [...imp.lines]; lines[i] = { ...l, qty: e.target.value }; setImp({ ...imp, lines }); }} className={inputCls} placeholder="SL" />
                <input type="number" min={0} value={l.unitCost} onChange={(e) => { const lines = [...imp.lines]; lines[i] = { ...l, unitCost: e.target.value }; setImp({ ...imp, lines }); }} className={inputCls} placeholder="Đơn giá" />
              </div>
            ))}
            <Btn onClick={() => setImp({ ...imp, lines: [...imp.lines, { sku: products[0].sku, qty: "1", unitCost: String(products[0].cost) }] })}>+ Thêm dòng</Btn>
            <span className="text-right text-sm">Tổng tiền hàng: <b>{vnd(imp.lines.reduce((s, l) => s + +l.qty * +l.unitCost, 0))}</b></span>
          </>
        )}
      </Modal>

      <Modal open={!!adj} title="Kiểm kho" onClose={() => setAdj(null)} footer={<><Btn onClick={() => setAdj(null)}>Hủy</Btn><Btn kind="primary" onClick={doAdjust}>Lưu phiếu kiểm</Btn></>}>
        {adj && (
          <>
            <Field label="Sản phẩm">
              <select value={adj.sku} onChange={(e) => setAdj({ ...adj, sku: e.target.value, actual: String(products.find((p) => p.sku === e.target.value)?.stock ?? 0) })} className={inputCls}>
                {products.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.name}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tồn trên hệ thống"><input disabled value={products.find((p) => p.sku === adj.sku)?.stock ?? 0} className={inputCls} /></Field>
              <Field label="Tồn thực tế"><input type="number" min={0} value={adj.actual} onChange={(e) => setAdj({ ...adj, actual: e.target.value })} className={inputCls} /></Field>
            </div>
            <Field label="Ghi chú"><input value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} className={inputCls} placeholder="Lý do chênh lệch" /></Field>
          </>
        )}
      </Modal>
    </>
  );
}

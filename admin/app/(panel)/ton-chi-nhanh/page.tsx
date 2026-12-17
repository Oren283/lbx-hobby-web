"use client";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, ChevronLeft, ChevronRight, ClipboardCheck, Download, PackageMinus, PackagePlus, Plus, Trash2 } from "lucide-react";
import type { Branch, BranchStockRow, StockTransfer } from "@/lib/data";
import { cx, vnd } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Search, Stat, Table, Tabs, Thumb, downloadCSV, inputCls, type Col } from "@/components/ui";

type Tab = "matrix" | "transfers";
type Line = { sku: string; qty: string; unitCost?: string };
type Form =
  | { kind: "transfer"; from: string; to: string; lines: Line[]; note: string }
  | { kind: "export"; from: string; lines: Line[]; note: string }
  | { kind: "import"; to: string; supplierId: string; lines: Line[]; note: string }
  | { kind: "stocktake"; from: string; sku: string; actual: string; note: string };

const LIMIT = 50;

function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-end gap-2 text-sm text-a-muted">
      <Btn kind="quiet" icon={ChevronLeft} title="Trang trước" disabled={page <= 1} onClick={() => onChange(page - 1)} />
      <span>Trang {page}/{pages}</span>
      <Btn kind="quiet" icon={ChevronRight} title="Trang sau" disabled={page >= pages} onClick={() => onChange(page + 1)} />
    </div>
  );
}

export default function BranchStockPage() {
  const { products, suppliers, branchCall } = useAdmin();
  const [tab, setTab] = useState<Tab>("matrix");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<BranchStockRow[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [tq, setTq] = useState("");
  const [tStore, setTStore] = useState("");
  const [tPage, setTPage] = useState(1);
  const [transfers, setTransfers] = useState<{ data: StockTransfer[]; pages: number; total: number } | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0); // tăng sau mỗi lần ghi → tải lại bảng

  const activeSup = suppliers.filter((s) => s.status === "Đang hợp tác");
  const nameOf = (sku: string) => products.find((p) => p.sku === sku)?.name ?? sku;
  const first = products[0];

  const loadMatrix = useCallback(async () => {
    const r = await branchCall((api) => api.matrix({ q: q.trim() || undefined, page, limit: LIMIT }));
    if (r.error || !r.data) return setLoadErr(r.error ?? "");
    setLoadErr("");
    setRows(r.data.data);
    setBranches(r.data.meta.branches);
    setTotals(r.data.meta.totals);
    setPages(r.data.meta.totalPages || 1);
    setTotal(r.data.meta.total);
  }, [branchCall, q, page]);

  const loadTransfers = useCallback(async () => {
    const r = await branchCall((api) => api.transfers({ q: tq.trim() || undefined, storeId: tStore || undefined, page: tPage }));
    if (r.error || !r.data) return setLoadErr(r.error ?? "");
    setLoadErr("");
    setTransfers({ data: r.data.data, pages: r.data.meta.totalPages || 1, total: r.data.meta.total });
  }, [branchCall, tq, tStore, tPage]);

  useEffect(() => {
    const t = setTimeout(() => (tab === "matrix" ? loadMatrix() : loadTransfers()), 250); // chờ gõ xong ô tìm kiếm
    return () => clearTimeout(t);
  }, [tab, loadMatrix, loadTransfers, tick]);

  const qtyAt = (sku: string, store: string) => rows.find((r) => r.sku === sku)?.byBranch[store];
  const defaultId = branches.find((b) => b.isDefault)?.id ?? branches[0]?.id ?? "";
  const otherThan = (id: string) => branches.find((b) => b.id !== id)?.id ?? "";

  const open = (f: Form) => {
    setErr("");
    setForm(f);
  };

  const submit = async () => {
    if (!form) return;
    const lines = form.kind === "stocktake" ? [] : form.lines.filter((l) => l.sku && +l.qty > 0);
    setBusy(true);
    let r: { error: string | null; data?: string | null };
    if (form.kind === "transfer") {
      r = await branchCall((api) => api.transfer({ fromStoreId: form.from, toStoreId: form.to, lines: lines.map((l) => ({ sku: l.sku, qty: +l.qty })), note: form.note.trim() || undefined }), ["moves"]);
    } else if (form.kind === "export") {
      r = await branchCall((api) => api.export({ storeId: form.from, lines: lines.map((l) => ({ sku: l.sku, qty: +l.qty })), reason: form.note.trim() }), ["products", "moves"]);
    } else if (form.kind === "import") {
      r = await branchCall((api) => api.import({ supplierId: form.supplierId, storeId: form.to, lines: lines.map((l) => ({ sku: l.sku, qty: +l.qty, unitCost: +(l.unitCost ?? 0) || 0 })), note: form.note.trim() || undefined }), ["products", "moves", "suppliers"]);
    } else {
      r = await branchCall((api) => api.stocktake({ sku: form.sku, storeId: form.from, actual: +form.actual, note: form.note.trim() || undefined }), ["products", "moves"]);
    }
    setBusy(false);
    setErr(r.error ?? "");
    if (r.error) return;
    const label = { transfer: "phiếu chuyển kho", export: "phiếu xuất kho", import: "phiếu nhập", stocktake: "phiếu kiểm kho" }[form.kind];
    setNote(r.data ? `Đã tạo ${label} ${r.data}.` : "Tồn thực tế khớp hệ thống, không tạo phiếu.");
    if (form.kind === "transfer") setTab("transfers");
    setForm(null);
    setTick((t) => t + 1);
  };

  const branchCols: Col<BranchStockRow>[] = branches.map((b) => ({
    h: <span className="block whitespace-normal leading-tight" title={b.name}>{b.name}</span>,
    w: "120px",
    align: "center",
    r: (row) => {
      const n = row.byBranch[b.id] ?? 0;
      return <span className={cx(n === 0 ? "text-a-muted" : "font-medium")}>{n}</span>;
    },
  }));

  const linesEditor = (f: Extract<Form, { lines: Line[] }>, withCost: boolean, from?: string) => (
    <>
      {f.lines.map((l, i) => {
        const have = from ? qtyAt(l.sku, from) : undefined;
        const setLine = (patch: Partial<Line>) => {
          const lines = [...f.lines];
          lines[i] = { ...l, ...patch };
          setForm({ ...f, lines } as Form);
        };
        return (
          <div key={i} className={cx("grid gap-2", withCost ? "grid-cols-[minmax(0,1fr)_80px_130px_38px]" : "grid-cols-[minmax(0,1fr)_80px_38px]")}>
            <select value={l.sku} onChange={(e) => setLine({ sku: e.target.value, unitCost: String(products.find((p) => p.sku === e.target.value)?.cost ?? 0) })} className={inputCls} aria-label="Sản phẩm">
              {products.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.name}</option>)}
            </select>
            <input type="number" min={1} value={l.qty} onChange={(e) => setLine({ qty: e.target.value })} className={inputCls} placeholder="SL" aria-label="Số lượng" title={have !== undefined ? `Chi nhánh đang có ${have}` : undefined} />
            {withCost && <input type="number" min={0} value={l.unitCost} onChange={(e) => setLine({ unitCost: e.target.value })} className={inputCls} placeholder="Đơn giá" aria-label="Đơn giá" />}
            <Btn kind="quiet" icon={Trash2} title="Xóa dòng" disabled={f.lines.length <= 1} onClick={() => setForm({ ...f, lines: f.lines.filter((_, j) => j !== i) } as Form)} />
          </div>
        );
      })}
      <Btn icon={Plus} onClick={() => setForm({ ...f, lines: [...f.lines, { sku: first?.sku ?? "", qty: "1", unitCost: String(first?.cost ?? 0) }] } as Form)}>Thêm dòng</Btn>
    </>
  );

  const branchSelect = (label: string, value: string, onChange: (v: string) => void, exclude?: string) => (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
        {branches.filter((b) => b.id !== exclude).map((b) => <option key={b.id} value={b.id}>{b.name}{b.isDefault ? " (mặc định)" : ""}</option>)}
      </select>
    </Field>
  );

  const noBranch = branches.length === 0;
  const title = form && { transfer: "Chuyển kho giữa chi nhánh", export: "Xuất kho khác", import: "Nhập hàng về chi nhánh", stocktake: "Kiểm kho chi nhánh" }[form.kind];
  const canSubmit = form && (form.kind === "stocktake" ? form.actual !== "" && +form.actual >= 0 : form.lines.some((l) => +l.qty > 0) && (form.kind !== "export" || form.note.trim() !== ""));

  return (
    <>
      <PageHead
        title="Tồn kho theo chi nhánh"
        sub="Số lượng từng sản phẩm ở mỗi chi nhánh, chuyển kho, nhập / xuất / kiểm kho theo chi nhánh"
        right={
          <>
            <Btn icon={ClipboardCheck} disabled={noBranch || !first} onClick={() => open({ kind: "stocktake", from: defaultId, sku: first.sku, actual: String(qtyAt(first.sku, defaultId) ?? 0), note: "" })}>Kiểm kho</Btn>
            <Btn icon={PackageMinus} disabled={noBranch || !first} onClick={() => open({ kind: "export", from: defaultId, lines: [{ sku: first.sku, qty: "1" }], note: "" })}>Xuất kho</Btn>
            <Btn icon={PackagePlus} disabled={noBranch || !first || !activeSup.length} onClick={() => open({ kind: "import", to: defaultId, supplierId: activeSup[0]?.id ?? "", lines: [{ sku: first.sku, qty: "1", unitCost: String(first.cost) }], note: "" })}>Nhập hàng</Btn>
            <Btn kind="primary" icon={ArrowLeftRight} disabled={branches.length < 2 || !first} onClick={() => open({ kind: "transfer", from: defaultId, to: otherThan(defaultId), lines: [{ sku: first.sku, qty: "1" }], note: "" })}>Chuyển kho</Btn>
          </>
        }
      />
      {loadErr && <span role="alert" className="text-sm text-t-bad">{loadErr}</span>}
      {noBranch && !loadErr && <span className="text-sm text-t-warn">Chưa có chi nhánh nào. Thêm cửa hàng ở trang Cửa hàng để chia tồn theo chi nhánh.</span>}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Tổng tồn mọi chi nhánh" value={totals.all ?? 0} sub={`${total} sản phẩm`} />
        {branches.slice(0, 3).map((b) => <Stat key={b.id} label={b.name} value={totals[b.id] ?? 0} sub={b.isDefault ? "Chi nhánh mặc định" : b.province} />)}
      </div>
      <Card>
        {note && <span className="text-sm text-t-ok">{note}</span>}
        <Tabs<Tab> items={[["matrix", "Tồn theo chi nhánh", total], ["transfers", "Lịch sử điều chuyển", transfers?.total]]} value={tab} onChange={setTab} />
        {tab === "matrix" ? (
          <>
            <div className="flex flex-wrap gap-2">
              <Search value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Tên hoặc mã sản phẩm" />
              <Btn icon={Download} className="ml-auto" onClick={() => downloadCSV("ton-chi-nhanh", ["Mã SP", "Sản phẩm", ...branches.map((b) => b.name), "Tổng", "Đang giữ", "Có thể bán"], rows.map((r) => [r.sku, r.name, ...branches.map((b) => r.byBranch[b.id] ?? 0), r.stock, r.held, r.available]))}>
                Xuất Excel
              </Btn>
            </div>
            <Table
              minWidth={560 + branches.length * 120}
              rows={rows}
              empty="Không có sản phẩm nào."
              cols={[
                { h: "Sản phẩm", r: (p) => <div className="flex items-center gap-3"><Thumb s={40} src={p.image} /><div className="flex min-w-0 flex-col"><span className="truncate font-medium">{p.name}</span><span className="text-[13px] text-a-muted">{p.sku}</span></div></div> },
                ...branchCols,
                { h: "Tổng", w: "80px", align: "center", r: (p) => <b>{p.stock}</b> },
                { h: "Đang giữ", w: "90px", align: "center", r: (p) => <span className="text-a-muted">{p.held}</span> },
                { h: "Có thể bán", w: "100px", align: "center", r: (p) => <span className={cx("font-semibold", p.available === 0 ? "text-t-bad" : p.available <= p.minStock ? "text-t-warn" : "text-t-ok")}>{p.available}</span> },
              ]}
            />
            <Pager page={page} pages={pages} onChange={setPage} />
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <Search value={tq} onChange={(v) => { setTq(v); setTPage(1); }} placeholder="Số phiếu hoặc mã sản phẩm" />
              <select value={tStore} onChange={(e) => { setTStore(e.target.value); setTPage(1); }} className={cx(inputCls, "sm:max-w-60")} aria-label="Lọc chi nhánh">
                <option value="">Mọi chi nhánh</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <Table
              minWidth={900}
              rows={transfers?.data ?? []}
              empty="Chưa có phiếu chuyển kho."
              cols={[
                { h: "Phiếu", w: "90px", r: (t) => <span className="font-semibold text-a-link">{t.slip}</span> },
                { h: "Thời gian", w: "130px", r: (t) => <span className="text-[13px] text-a-muted">{t.t}</span> },
                { h: "Từ → Đến", w: "240px", r: (t) => <span className="text-[13px]">{t.fromName} <span className="text-a-muted">→</span> {t.toName}</span> },
                { h: "Hàng chuyển", r: (t) => <span className="line-clamp-2 text-[13px]">{t.lines.map((l) => `${l.name || nameOf(l.sku)} × ${l.qty}`).join(", ")}</span> },
                { h: "Ghi chú", w: "180px", r: (t) => <span className="text-[13px] text-a-muted">{t.note ? `${t.note} · ` : ""}{t.by}</span> },
              ]}
            />
            <Pager page={tPage} pages={transfers?.pages ?? 1} onChange={setTPage} />
          </>
        )}
      </Card>

      <Modal
        open={!!form}
        title={title}
        onClose={() => setForm(null)}
        width={form?.kind === "stocktake" ? 560 : 720}
        footer={<><Btn onClick={() => setForm(null)}>Hủy</Btn><Btn kind="primary" disabled={busy || !canSubmit} onClick={submit}>{form?.kind === "stocktake" ? "Lưu phiếu kiểm" : "Tạo phiếu"}</Btn></>}
      >
        {form?.kind === "transfer" && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {branchSelect("Chuyển từ chi nhánh", form.from, (v) => setForm({ ...form, from: v, to: form.to === v ? otherThan(v) : form.to }))}
              {branchSelect("Đến chi nhánh", form.to, (v) => setForm({ ...form, to: v }), form.from)}
            </div>
            {linesEditor(form, false, form.from)}
            <Field label="Ghi chú"><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} placeholder="Lý do điều chuyển" /></Field>
          </>
        )}
        {form?.kind === "export" && (
          <>
            {branchSelect("Xuất từ chi nhánh", form.from, (v) => setForm({ ...form, from: v }))}
            {linesEditor(form, false, form.from)}
            <Field label="Lý do xuất (bắt buộc)"><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} placeholder="Hàng hỏng, trưng bày, quà tặng…" /></Field>
            <span className="text-[13px] text-a-muted">Phiếu XH trừ tồn của chi nhánh và tổng tồn, ghi giá vốn hiện tại vào thẻ kho.</span>
          </>
        )}
        {form?.kind === "import" && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Nhà cung cấp (đang hợp tác)">
                <select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })} className={inputCls}>
                  {activeSup.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
                </select>
              </Field>
              {branchSelect("Nhập về chi nhánh", form.to, (v) => setForm({ ...form, to: v }))}
            </div>
            {linesEditor(form, true)}
            <span className="text-right text-sm">Tổng tiền hàng: <b>{vnd(form.lines.reduce((s, l) => s + +l.qty * +(l.unitCost ?? 0), 0))}</b></span>
          </>
        )}
        {form?.kind === "stocktake" && (
          <StocktakeFields form={form} setForm={setForm} branchSelect={branchSelect} products={products} />
        )}
        {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      </Modal>
    </>
  );
}

/** Kiểm kho 1 sản phẩm tại 1 chi nhánh: tồn hệ thống lấy theo chi nhánh từ server (bảng có thể đang ở trang khác). */
function StocktakeFields({ form, setForm, branchSelect, products }: {
  form: Extract<Form, { kind: "stocktake" }>;
  setForm: (f: Form) => void;
  branchSelect: (label: string, value: string, onChange: (v: string) => void) => React.ReactNode;
  products: { sku: string; name: string }[];
}) {
  const { branchCall } = useAdmin();
  const [sys, setSys] = useState<number | null>(null);
  const { sku, from } = form;
  useEffect(() => {
    let live = true;
    setSys(null);
    branchCall((api) => api.matrix({ q: sku, page: 1, limit: 20 })).then((r) => {
      if (!live) return;
      const qty = r.data?.data.find((x) => x.sku === sku)?.byBranch[from] ?? 0;
      setSys(qty);
      setForm({ ...form, actual: String(qty) }); // gợi ý tồn thực tế = tồn hệ thống, nhân viên sửa theo số đếm
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ tải lại khi đổi sản phẩm / chi nhánh
  }, [sku, from, branchCall]);
  const diff = sys === null || form.actual === "" ? null : +form.actual - sys;
  return (
    <>
      {branchSelect("Chi nhánh kiểm", form.from, (v) => setForm({ ...form, from: v }))}
      <Field label="Sản phẩm">
        <select value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className={inputCls}>
          {products.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.name}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tồn hệ thống tại chi nhánh"><input disabled value={sys ?? "…"} className={inputCls} /></Field>
        <Field label="Tồn thực tế"><input type="number" min={0} value={form.actual} onChange={(e) => setForm({ ...form, actual: e.target.value })} className={inputCls} /></Field>
      </div>
      {diff !== null && diff !== 0 && <Badge tone={diff > 0 ? "ok" : "bad"}>Chênh lệch {diff > 0 ? "+" : ""}{diff}</Badge>}
      <Field label="Ghi chú"><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} placeholder="Lý do chênh lệch" /></Field>
    </>
  );
}

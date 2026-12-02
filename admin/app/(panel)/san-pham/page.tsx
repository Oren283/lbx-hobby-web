"use client";
import { useState } from "react";
import { Ban, Eye, EyeOff, Pencil, Plus, Trash2, X } from "lucide-react";
import { categoryTree, stockLabel, type Product, type ProductStatus } from "@/lib/data";
import { vnd, discountPct } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, CheckBox, Field, Modal, PageHead, Search, Table, Thumb, inputCls } from "@/components/ui";

const PSTATUS: ProductStatus[] = ["Đang bán", "Ẩn", "Ngừng bán"];
type Draft = Omit<Product, "price" | "oldPrice" | "stock" | "cost"> & { price: string; oldPrice: string; stock: string; cost: string; orig: string | null };
const STORE_URL = process.env.NEXT_PUBLIC_STORE_URL ?? "http://localhost:3000";

export default function ProductsPage() {
  const { products, categories, saveProduct, setProductStatus, deleteProducts, can } = useAdmin();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [st, setSt] = useState("");
  const [sel, setSel] = useState<string[]>([]);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [del, setDel] = useState<string[] | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const writable = can("products");
  const catName = (slug: string) => categories.find((c) => c.slug === slug)?.name ?? slug;

  const rows = products.filter(
    (p) => (!st || stockLabel(p) === st) && (!cat || categoryTree(cat, categories).includes(p.category)) && (!q || (p.name + p.sku).toLowerCase().includes(q.toLowerCase())),
  );
  const setStatus = async (skus: string[], status: ProductStatus) => {
    setBusy(true);
    const e = await setProductStatus(skus, status);
    setBusy(false);
    setErr(e ?? "");
    setNote("");
  };
  const remove = async (skus: string[]) => {
    // Server: sản phẩm đã có đơn → chuyển "Ngừng bán" thay vì xóa (API.md §8.7)
    setBusy(true);
    const r = await deleteProducts(skus);
    setBusy(false);
    setErr(r.error ?? "");
    if (r.error) return;
    setNote(r.discontinued.length ? `Đã có đơn hàng nên chuyển sang “Ngừng bán”: ${r.discontinued.join(", ")}` : "");
    setSel((v) => v.filter((k) => !skus.includes(k)));
    setDel(null);
    setView(null);
  };
  const open = (d: Draft) => {
    setErr("");
    setEdit(d);
  };
  const save = async () => {
    if (!edit) return;
    const { orig, ...d } = edit;
    setBusy(true);
    const e = await saveProduct(
      {
        sku: d.sku.trim().toUpperCase(),
        name: d.name.trim(),
        brand: d.brand.trim(),
        category: d.category,
        price: +d.price || 0,
        oldPrice: +d.oldPrice || null,
        cost: +d.cost || 0,
        minStock: d.minStock,
        status: d.status,
        isNew: d.isNew,
        featured: d.featured,
        stock: orig ? undefined : +d.stock || 0, // sửa: tồn chỉ đổi qua Kho hàng
      },
      orig,
    );
    setBusy(false);
    setErr(e ?? "");
    if (!e) setEdit(null);
  };
  const toDraft = (p: Product): Draft => ({ ...p, price: String(p.price), oldPrice: String(p.oldPrice ?? ""), stock: String(p.stock), cost: String(p.cost), orig: p.sku });
  const f = (k: "name" | "sku" | "price" | "oldPrice" | "stock" | "cost" | "brand", l: string, type = "text") =>
    edit && <Field label={l}><input type={type} value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} className={inputCls} /></Field>;
  const statusSel = (p: Product) => (
    <select value={p.status} onClick={(e) => e.stopPropagation()} onChange={(e) => setStatus([p.sku], e.target.value as ProductStatus)} className={`${inputCls} h-8 px-2`} disabled={!writable || busy}>
      {PSTATUS.map((x) => <option key={x}>{x}</option>)}
    </select>
  );
  const v = view ? products.find((x) => x.sku === view) : undefined;

  return (
    <>
      <PageHead
        title="Sản phẩm"
        sub={`${products.length} sản phẩm`}
        right={writable && (
          <Btn kind="primary" icon={Plus} onClick={() => open({ orig: null, sku: "", slug: "", name: "", brand: "Bandai", category: categories[0]?.slug ?? "", price: "", oldPrice: "", stock: "0", cost: "", minStock: 3, status: "Đang bán", sold: 0 })}>
            Thêm sản phẩm
          </Btn>
        )}
      />
      <Card>
        <div className="flex flex-wrap gap-2">
          <Search value={q} onChange={setQ} placeholder="Tên hoặc mã sản phẩm" />
          <select value={cat} onChange={(e) => setCat(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="">Tất cả danh mục</option>
            {categories.map((c) => <option key={c.id} value={c.slug}>{c.parent ? "  — " : ""}{c.name}</option>)}
          </select>
          <select value={st} onChange={(e) => setSt(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="">Mọi trạng thái</option>
            {["Đang bán", "Sắp hết", "Hết hàng", "Ẩn", "Ngừng bán"].map((x) => <option key={x}>{x}</option>)}
          </select>
        </div>
        {err && !edit && !del && <span role="alert" className="text-sm text-t-bad">{err}</span>}
        {note && <span className="text-sm text-t-warn">{note}</span>}
        {sel.length > 0 && writable && (
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-a-hover px-3 py-2">
            <span className="text-sm font-medium">Đã chọn {sel.length}</span>
            <span className="flex-1" />
            <Btn icon={Eye} onClick={() => setStatus(sel, "Đang bán")}>Mở bán</Btn>
            <Btn icon={EyeOff} onClick={() => setStatus(sel, "Ẩn")}>Ẩn</Btn>
            <Btn icon={Ban} onClick={() => setStatus(sel, "Ngừng bán")}>Ngừng bán</Btn>
            <Btn kind="danger" icon={Trash2} onClick={() => setDel(sel.slice())}>Xóa</Btn>
            <Btn kind="quiet" icon={X} onClick={() => setSel([])} title="Bỏ chọn" />
          </div>
        )}
        <Table
          minWidth={1060}
          rows={rows}
          onRow={(p) => setView(p.sku)}
          cols={[
            {
              h: <CheckBox on={rows.length > 0 && rows.every((r) => sel.includes(r.sku))} onClick={() => setSel(rows.every((r) => sel.includes(r.sku)) ? [] : rows.map((r) => r.sku))} />,
              w: "24px",
              r: (p) => <CheckBox on={sel.includes(p.sku)} onClick={() => setSel((s) => (s.includes(p.sku) ? s.filter((x) => x !== p.sku) : [...s, p.sku]))} />,
            },
            { h: "Sản phẩm", r: (p) => <div className="flex items-center gap-3"><Thumb /><div className="flex min-w-0 flex-col"><span className="font-medium">{p.name}</span><span className="text-[13px] text-a-muted">{p.sku}</span></div></div> },
            { h: "Danh mục", w: "120px", r: (p) => <span className="text-[13px]">{catName(p.category)}</span> },
            { h: "Giá", w: "120px", align: "right", r: (p) => <div className="flex flex-col"><span className="font-semibold text-brand">{vnd(p.price)}</span>{p.oldPrice && <span className="text-xs text-a-muted line-through">{vnd(p.oldPrice)}</span>}</div> },
            { h: "Tồn kho", w: "80px", align: "center", r: (p) => <span className={p.stock <= p.minStock ? "font-semibold text-t-warn" : "font-semibold"}>{p.stock}</span> },
            { h: "Trạng thái", w: "110px", r: (p) => <Badge>{stockLabel(p)}</Badge> },
            { h: "Cập nhật", w: "130px", r: statusSel },
            {
              h: "",
              w: "120px",
              align: "right",
              r: (p) => (
                <div onClick={(e) => e.stopPropagation()} className="flex justify-end gap-0.5">
                  <Btn kind="quiet" icon={Eye} onClick={() => setView(p.sku)} title="Xem" />
                  {writable && <Btn kind="quiet" icon={Pencil} onClick={() => open(toDraft(p))} title="Sửa" />}
                  {writable && <Btn kind="quiet" icon={Trash2} onClick={() => setDel([p.sku])} title="Xóa" className="text-t-bad" />}
                </div>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        open={!!edit}
        title={edit?.orig ? "Sửa sản phẩm" : "Thêm sản phẩm"}
        onClose={() => setEdit(null)}
        width={640}
        footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={busy || !edit?.name || !edit?.sku || (!edit.orig && products.some((p) => p.sku === edit.sku.trim().toUpperCase()))} onClick={save}>Lưu</Btn></>}
      >
        {edit && (
          <>
            <div className="flex gap-2">
              {[0, 1, 2].map((i) => <Thumb key={i} s={72} />)}
              <div className="flex size-[72px] items-center justify-center rounded-md border border-dashed border-a-line"><Plus size={20} className="text-a-muted" /></div>
            </div>
            {f("name", "Tên sản phẩm")}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {edit.orig ? <Field label="Mã sản phẩm"><input value={edit.sku} disabled className={inputCls} /></Field> : f("sku", "Mã sản phẩm")}
              {f("brand", "Thương hiệu")}
              <Field label="Danh mục">
                <select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} className={inputCls}>
                  {categories.map((c) => <option key={c.id} value={c.slug}>{c.parent ? "  — " : ""}{c.name}</option>)}
                </select>
              </Field>
              <Field label="Hiển thị">
                <select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as ProductStatus })} className={inputCls}>
                  {PSTATUS.map((x) => <option key={x}>{x}</option>)}
                </select>
              </Field>
              {f("price", "Giá bán (₫)", "number")}
              {f("oldPrice", "Giá gốc (₫)", "number")}
              {f("cost", "Giá vốn (₫)", "number")}
              {edit.orig
                ? <Field label="Tồn kho (đổi qua Kho hàng)"><input value={edit.stock} disabled className={inputCls} /></Field>
                : f("stock", "Tồn đầu kỳ", "number")}
            </div>
            {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
          </>
        )}
      </Modal>

      {v && (
        <Modal
          open
          title="Chi tiết sản phẩm"
          onClose={() => setView(null)}
          width={720}
          footer={
            <>
              {writable && <Btn kind="danger" icon={Trash2} onClick={() => setDel([v.sku])} className="mr-auto">Xóa</Btn>}
              <Btn icon={Eye} onClick={() => window.open(`${STORE_URL}/san-pham/${v.slug}`, "_blank")}>Xem trên website</Btn>
              {writable && <Btn kind="primary" icon={Pencil} onClick={() => { setView(null); open(toDraft(v)); }}>Sửa</Btn>}
            </>
          }
        >
          <div className="grid gap-5 md:grid-cols-[240px_minmax(0,1fr)]">
            <div className="flex flex-col gap-2"><Thumb s={240} /></div>
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap gap-2"><Badge>{stockLabel(v)}</Badge>{discountPct(v.price, v.oldPrice) > 0 && <Badge tone="bad">-{discountPct(v.price, v.oldPrice)}%</Badge>}</div>
              <span className="text-lg font-semibold">{v.name}</span>
              <div className="flex items-baseline gap-2.5"><span className="text-[22px] font-bold text-brand">{vnd(v.price)}</span>{v.oldPrice && <span className="text-sm text-a-muted line-through">{vnd(v.oldPrice)}</span>}</div>
              <div className="grid grid-cols-[130px_minmax(0,1fr)] gap-y-2 text-sm">
                {[["Mã sản phẩm", v.sku], ["Thương hiệu", v.brand], ["Danh mục", catName(v.category)], ["Giá vốn", vnd(v.cost)], ["Tồn kho", v.stock], ["Đã bán", v.sold]].map(([a, b]) => (
                  <span key={a as string} className="contents"><span className="text-a-muted">{a}</span><span>{b}</span></span>
                ))}
              </div>
              <Field label="Cập nhật trạng thái"><div className="w-[200px]">{statusSel(v)}</div></Field>
            </div>
          </div>
        </Modal>
      )}

      <Modal
        open={!!del}
        title={`Xóa ${del?.length ?? 0} sản phẩm?`}
        onClose={() => setDel(null)}
        width={440}
        footer={<><Btn onClick={() => setDel(null)}>Không</Btn><Btn kind="danger" disabled={busy} onClick={() => del && remove(del)}>Xóa</Btn></>}
      >
        <span className="text-sm text-a-muted">Sản phẩm đã phát sinh đơn hàng sẽ được chuyển sang “Ngừng bán” thay vì xóa hẳn.</span>
        {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      </Modal>
    </>
  );
}

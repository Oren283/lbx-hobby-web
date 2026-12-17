"use client";
import { useState } from "react";
import { Ban, Eye, EyeOff, Loader2, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { categoryTree, flattenCategories, parseSpecs, specsText, stockLabel, type Product, type ProductStatus } from "@/lib/data";
import { vnd, discountPct, releaseLabel } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, CheckBox, Field, Modal, PageHead, Search, Table, Thumb, inputCls } from "@/components/ui";

const PSTATUS: ProductStatus[] = ["Đang bán", "Ẩn", "Ngừng bán"];
type Draft = Omit<Product, "price" | "oldPrice" | "flashPrice" | "stock" | "cost" | "deposit" | "features" | "specs"> & { price: string; oldPrice: string; flashPrice: string; deposit: string; stock: string; cost: string; featuresText: string; specsText: string; orig: string | null };

/** ISO → giá trị của <input type="datetime-local"> (giờ máy đang dùng). */
const toLocalInput = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const flashRunning = (p: Product) => Boolean(p.flashSale && p.flashPrice && p.flashPrice < p.price && p.flashEndsAt && new Date(p.flashEndsAt) > new Date());
const STORE_URL = process.env.NEXT_PUBLIC_STORE_URL ?? "http://localhost:3000";
const MAX_IMAGES = 20; // giới hạn của server (API.md §7.5)
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Quản lý ảnh trong form: tải lên ngay khi chọn (POST /admin/uploads), sản phẩm chỉ đổi khi bấm "Lưu".
 * Ảnh đầu tiên là ảnh đại diện. `update` nhận hàm để không ghi đè các ô khác người dùng đang gõ trong lúc chờ tải.
 */
function ImageEditor({ images, update }: { images: string[]; update: (fn: (prev: string[]) => string[]) => void }) {
  const { uploadImage } = useAdmin();
  const [pending, setPending] = useState(0);
  const [err, setErr] = useState("");
  const add = async (files: FileList | null) => {
    const list = [...(files ?? [])].slice(0, Math.max(0, MAX_IMAGES - images.length));
    if (!list.length) return;
    setErr("");
    setPending((n) => n + list.length);
    const errors: string[] = [];
    for (const file of list) {
      // Kiểm tra nhanh ở trình duyệt; server vẫn kiểm tra lại theo nội dung file
      const r = file.size > MAX_BYTES ? { error: "ảnh tối đa 5 MB." } : await uploadImage(file);
      setPending((n) => n - 1);
      if (r.error || !("url" in r) || !r.url) errors.push(`${file.name}: ${r.error}`);
      else {
        const url = r.url;
        update((prev) => [...prev, url]);
      }
    }
    setErr(errors.join(" · "));
  };
  const move = (i: number) => update((prev) => [prev[i], ...prev.filter((_, j) => j !== i)]);
  const remove = (i: number) => update((prev) => prev.filter((_, j) => j !== i));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-2">
        {images.map((src, i) => (
          <div key={src} className="group relative">
            <Thumb s={72} src={src} alt={`Ảnh ${i + 1}`} />
            {i === 0 ? (
              <span className="absolute inset-x-0 bottom-0 rounded-b-md bg-black/55 py-0.5 text-center text-[10px] font-medium text-white">Ảnh đại diện</span>
            ) : (
              <button type="button" onClick={() => move(i)} title="Đặt làm ảnh đại diện" aria-label={`Đặt ảnh ${i + 1} làm ảnh đại diện`} className="absolute bottom-1 left-1 flex size-6 items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100">
                <Star size={13} />
              </button>
            )}
            <button type="button" onClick={() => remove(i)} title="Bỏ ảnh" aria-label={`Bỏ ảnh ${i + 1}`} className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-black/55 text-white">
              <X size={13} />
            </button>
          </div>
        ))}
        {Array.from({ length: pending }, (_, i) => (
          <div key={`p${i}`} className="flex size-[72px] items-center justify-center rounded-md bg-a-hover" aria-label="Đang tải ảnh lên"><Loader2 size={20} className="animate-spin text-a-muted" /></div>
        ))}
        {images.length + pending < MAX_IMAGES && (
          <label title="Thêm ảnh" className="flex size-[72px] cursor-pointer items-center justify-center rounded-md border border-dashed border-a-line hover:bg-a-hover focus-within:ring-2 focus-within:ring-a-link">
            <Plus size={20} className="text-a-muted" />
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" aria-label="Thêm ảnh sản phẩm" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          </label>
        )}
      </div>
      <span className="text-xs text-a-muted">JPG, PNG hoặc WEBP, tối đa 5 MB/ảnh. Ảnh đầu tiên là ảnh đại diện; di chuột vào ảnh khác và bấm ★ để đổi.</span>
      {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
    </div>
  );
}

/** Giá trị bộ lọc "sản phẩm chưa có danh mục" (không trùng slug nào: slug không có dấu gạch dưới). */
const NO_CATEGORY = "__none";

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
  const catName = (slug: string) => (slug ? categories.find((c) => c.slug === slug)?.name ?? slug : "Chưa xác định");

  const rows = products.filter(
    (p) => (!st || stockLabel(p) === st) && (!cat || (cat === NO_CATEGORY ? !p.category : categoryTree(cat, categories).includes(p.category))) && (!q || (p.name + p.sku).toLowerCase().includes(q.toLowerCase())),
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
    // Kiểm tra nhanh trước khi gửi (server vẫn kiểm tra lại)
    if (!(+d.price > 0)) return setErr("Giá bán phải lớn hơn 0.");
    if (+d.oldPrice && +d.oldPrice <= +d.price) return setErr(`Giá gốc (${vnd(+d.oldPrice)}) phải lớn hơn giá bán (${vnd(+d.price)}). Để trống nếu sản phẩm không giảm giá.`);
    if (+d.cost < 0) return setErr("Giá vốn không được âm.");
    if (d.flashSale) {
      if (!(+d.flashPrice > 0)) return setErr("Vui lòng nhập giá flash sale.");
      if (!d.flashEndsAt) return setErr("Vui lòng chọn giờ kết thúc flash sale.");
      if (new Date(d.flashEndsAt) > new Date() && +d.flashPrice >= +d.price) return setErr("Giá flash sale phải nhỏ hơn giá bán.");
    }
    if (d.isPreorder && +d.deposit && +d.deposit >= +d.price) return setErr("Tiền cọc phải nhỏ hơn giá bán.");
    // "+ ý" hay "- ý" đều được: bỏ dấu đầu dòng
    const features = d.featuresText.split(/\r?\n/).map((l) => l.trim().replace(/^[+\-•*]\s*/, "")).filter(Boolean);
    const specs = parseSpecs(d.specsText);
    if (features.length > 100 || specs.length > 100) return setErr("Tối đa 100 ý thông tin và 100 dòng đặc điểm.");
    setBusy(true);
    const e = await saveProduct(
      {
        sku: d.sku.trim().toUpperCase() || undefined, // trống → server tự tạo
        name: d.name.trim(),
        brand: d.brand.trim(),
        category: d.category,
        price: +d.price || 0,
        oldPrice: +d.oldPrice || null,
        flashSale: Boolean(d.flashSale),
        flashPrice: +d.flashPrice || null,
        flashEndsAt: d.flashEndsAt ? new Date(d.flashEndsAt).toISOString() : null,
        cost: +d.cost || 0,
        minStock: d.minStock,
        status: d.status,
        isNew: d.isNew,
        featured: d.featured,
        isPreorder: Boolean(d.isPreorder),
        deposit: d.isPreorder ? +d.deposit || null : null,
        releaseDate: d.isPreorder ? d.releaseDate || null : null,
        images: d.images,
        features,
        specs,
        stock: orig ? undefined : +d.stock || 0, // sửa: tồn chỉ đổi qua Kho hàng
      },
      orig,
    );
    setBusy(false);
    setErr(e ?? "");
    if (!e) setEdit(null);
  };
  const toDraft = ({ features, specs, ...p }: Product): Draft => ({ ...p, featuresText: features.join("\n"), specsText: specsText(specs), price: String(p.price), oldPrice: String(p.oldPrice ?? ""), flashPrice: String(p.flashPrice ?? ""), deposit: String(p.deposit ?? ""), flashEndsAt: toLocalInput(p.flashEndsAt), stock: String(p.stock), cost: String(p.cost), orig: p.sku });
  const f = (k: "name" | "price" | "oldPrice" | "flashPrice" | "deposit" | "stock" | "cost" | "brand", l: string, type = "text") =>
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
          <Btn kind="primary" icon={Plus} onClick={() => open({ orig: null, sku: "", slug: "", name: "", brand: "Bandai", category: categories[0]?.slug ?? "", price: "", oldPrice: "", flashPrice: "", deposit: "", stock: "0", cost: "", minStock: 3, status: "Đang bán", sold: 0, images: [], featuresText: "", specsText: "" })}>
            Thêm sản phẩm
          </Btn>
        )}
      />
      <Card>
        <div className="flex flex-wrap gap-2">
          <Search value={q} onChange={setQ} placeholder="Tên hoặc mã sản phẩm" />
          <select value={cat} onChange={(e) => setCat(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="">Tất cả danh mục</option>
            <option value={NO_CATEGORY}>Chưa xác định</option>
            {flattenCategories(categories).map(({ c, depth }) => <option key={c.id} value={c.slug}>{"  ".repeat(depth) + (depth ? "└ " : "")}{c.name}</option>)}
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
            { h: "Sản phẩm", r: (p) => <div className="flex items-center gap-3"><Thumb src={p.images[0]} /><div className="flex min-w-0 flex-col"><span className="font-medium">{p.name}</span><span className="text-[13px] text-a-muted">{p.sku}</span></div></div> },
            { h: "Danh mục", w: "120px", r: (p) => <span className="text-[13px]">{catName(p.category)}</span> },
            { h: "Giá", w: "120px", align: "right", r: (p) => <div className="flex flex-col"><span className="font-semibold text-brand">{vnd(p.price)}</span>{p.oldPrice && <span className="text-xs text-a-muted line-through">{vnd(p.oldPrice)}</span>}{flashRunning(p) && <span className="text-xs font-medium text-t-bad">⚡ {vnd(p.flashPrice ?? 0)}</span>}{p.isPreorder && p.deposit ? <span className="text-xs font-medium text-t-info">Cọc {vnd(p.deposit)}</span> : null}</div> },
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
        footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={busy || !edit?.name || (!edit.orig && products.some((p) => p.sku === edit.sku.trim().toUpperCase()))} onClick={save}>Lưu</Btn></>}
      >
        {edit && (
          <>
            <ImageEditor images={edit.images} update={(fn) => setEdit((e) => (e ? { ...e, images: fn(e.images) } : e))} />
            {f("name", "Tên sản phẩm")}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {edit.orig ? <Field label="Mã sản phẩm"><input value={edit.sku} disabled className={inputCls} /></Field> : <Field label="Mã sản phẩm"><input value={edit.sku} onChange={(e) => setEdit({ ...edit, sku: e.target.value })} className={inputCls} placeholder="Để trống để tự tạo" /></Field>}
              {f("brand", "Thương hiệu")}
              <Field label="Danh mục">
                <select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} className={inputCls}>
                  <option value="">Chưa xác định (để trống)</option>
                  {flattenCategories(categories).map(({ c, depth }) => <option key={c.id} value={c.slug}>{"  ".repeat(depth) + (depth ? "└ " : "")}{c.name}</option>)}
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
            <div className="flex flex-col gap-3 rounded-md border border-a-line p-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={Boolean(edit.flashSale)} onChange={(e) => { setEdit({ ...edit, flashSale: e.target.checked }); setErr(""); }} className="size-4 accent-brand" />
                Bật flash sale (đồng hồ đếm ngược trên trang sản phẩm)
              </label>
              {edit.flashSale && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {f("flashPrice", "Giá flash sale (₫)", "number")}
                  <Field label="Kết thúc lúc"><input type="datetime-local" value={edit.flashEndsAt ?? ""} onChange={(e) => { setEdit({ ...edit, flashEndsAt: e.target.value }); setErr(""); }} className={inputCls} /></Field>
                  <span className="text-xs text-a-muted sm:col-span-2">Hết giờ, giá tự về giá bán. Đơn hàng luôn tính theo giá tại lúc đặt.</span>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-3 rounded-md border border-a-line p-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={Boolean(edit.isPreorder)} onChange={(e) => { setEdit({ ...edit, isPreorder: e.target.checked }); setErr(""); }} className="size-4 accent-brand" />
                Hàng đặt trước
              </label>
              {edit.isPreorder && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {f("deposit", "Tiền cọc mỗi sản phẩm (₫)", "number")}
                  <Field label="Tháng phát hành"><input type="month" value={edit.releaseDate ?? ""} onChange={(e) => setEdit({ ...edit, releaseDate: e.target.value })} className={inputCls} /></Field>
                  <span className="text-xs text-a-muted sm:col-span-2">Có tiền cọc thì khách đặt được khi chưa có hàng, trả cọc qua VNPay (không COD) và trả phần còn lại khi nhận. Nhập kho trước khi giao.</span>
                </div>
              )}
            </div>
            <Field label="Thông tin sản phẩm (mỗi ý một dòng; hiện đầu khung đặc điểm)">
              <textarea value={edit.featuresText} onChange={(e) => setEdit({ ...edit, featuresText: e.target.value })} rows={4} placeholder={"Mô hình chưa được lắp ráp; bạn cần lắp theo sách hướng dẫn\nMô hình được lắp theo kiểu bấm khớp; không phải dùng keo dán"} className={`${inputCls} min-h-[100px] py-2`} />
            </Field>
            <Field label="Đặc điểm (mỗi dòng “Nhãn: giá trị”; Thương hiệu, Mã sản phẩm, Tình trạng tự thêm)">
              <textarea value={edit.specsText} onChange={(e) => setEdit({ ...edit, specsText: e.target.value })} rows={4} placeholder={"Chất liệu: ABS, PVC\nChiều cao: Khoảng 180mm\nPhụ kiện: Vũ khí, tay thay thế, đế trưng bày"} className={`${inputCls} min-h-[100px] py-2`} />
              {edit.specsText.trim() && (
                <span className="text-xs text-a-muted">Xem trước: {parseSpecs(edit.specsText).map((s) => `${s.label} → ${s.value}`).join(" · ") || "chưa có dòng hợp lệ"}</span>
              )}
            </Field>
            <span className="text-xs text-a-muted">LBX Bot dùng đúng các dòng này để trả lời khi khách hỏi chi tiết sản phẩm, kèm ảnh sản phẩm.</span>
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
            <div className="flex flex-col gap-2">
              <Thumb s={240} src={v.images[0]} alt={v.name} />
              {v.images.length > 1 && <div className="flex flex-wrap gap-1.5">{v.images.slice(1, 7).map((src) => <Thumb key={src} s={36} src={src} />)}</div>}
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap gap-2"><Badge>{stockLabel(v)}</Badge>{discountPct(v.price, v.oldPrice) > 0 && <Badge tone="bad">-{discountPct(v.price, v.oldPrice)}%</Badge>}</div>
              <span className="text-lg font-semibold">{v.name}</span>
              <div className="flex items-baseline gap-2.5"><span className="text-[22px] font-bold text-brand">{vnd(v.price)}</span>{v.oldPrice && <span className="text-sm text-a-muted line-through">{vnd(v.oldPrice)}</span>}</div>
              <div className="grid grid-cols-[130px_minmax(0,1fr)] gap-y-2 text-sm">
                {[["Mã sản phẩm", v.sku], ["Thương hiệu", v.brand], ...(v.isPreorder ? [["Đặt trước", [v.deposit ? `Cọc ${vnd(v.deposit)}` : "Không cọc", releaseLabel(v.releaseDate) && `phát hành ${releaseLabel(v.releaseDate)}`].filter(Boolean).join(" · ")]] : []), ["Danh mục", catName(v.category)], ["Giá vốn", vnd(v.cost)], ["Tồn kho", v.stock], ["Đã bán", v.sold]].map(([a, b]) => (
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

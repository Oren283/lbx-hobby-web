"use client";
import { useState } from "react";
import { FolderTree, Pencil, Plus, Trash2 } from "lucide-react";
import { categoryTree, type Category } from "@/lib/data";
import { slugify } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Table, inputCls } from "@/components/ui";

export default function CategoriesPage() {
  const { categories, setCategories, products, audit } = useAdmin();
  const [edit, setEdit] = useState<(Category & { isNew?: boolean }) | null>(null);
  const [err, setErr] = useState("");
  // Hiển thị dạng cây: cha rồi tới con
  const ordered = categories.filter((c) => !c.parent).flatMap((c) => [c, ...categories.filter((k) => k.parent === c.id)]);
  const count = (c: Category) => products.filter((p) => categoryTree(c.slug, categories).includes(p.category)).length;
  const save = () => {
    if (!edit) return;
    const slug = edit.slug || slugify(edit.name);
    if (categories.some((c) => c.slug === slug && c.id !== edit.id)) return setErr("Đường dẫn (slug) đã tồn tại.");
    const { isNew, ...c } = { ...edit, slug };
    setCategories((l) => (isNew ? [...l, c] : l.map((x) => (x.id === c.id ? c : x))));
    audit(isNew ? "Thêm danh mục" : "Cập nhật danh mục", "Danh mục", c.name);
    setEdit(null);
  };
  const remove = (c: Category) => {
    if (count(c) > 0 || categories.some((k) => k.parent === c.id)) return alert("Danh mục còn sản phẩm hoặc danh mục con, không thể xóa.");
    setCategories((l) => l.filter((x) => x.id !== c.id));
    audit("Xóa danh mục", "Danh mục", c.name);
  };
  const toggle = (c: Category, k: "visible" | "showInMenu") => {
    setCategories((l) => l.map((x) => (x.id === c.id ? { ...x, [k]: !x[k] } : x)));
    audit("Cập nhật danh mục", "Danh mục", `${c.name} · ${k === "visible" ? "hiển thị" : "menu"}: ${c[k] ? "bật → tắt" : "tắt → bật"}`);
  };
  const sw = (on: boolean, f: () => void) => (
    <button onClick={f} role="switch" aria-checked={on} className={`relative h-5 w-9 rounded-full transition-colors ${on ? "bg-t-ok" : "bg-a-line"}`}>
      <span className={`absolute top-0.5 size-4 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
    </button>
  );
  return (
    <>
      <PageHead
        title="Danh mục"
        sub={`${categories.length} danh mục`}
        right={<Btn kind="primary" icon={Plus} onClick={() => { setErr(""); setEdit({ id: "c" + Date.now(), slug: "", name: "", visible: true, showInMenu: true, isNew: true }); }}>Thêm danh mục</Btn>}
      />
      <Card>
        <Table
          minWidth={760}
          rows={ordered}
          cols={[
            { h: "Tên danh mục", r: (c) => <span className={`flex items-center gap-2 ${c.parent ? "pl-6 text-a-muted" : "font-medium"}`}>{c.parent ? "└" : <FolderTree size={16} />} {c.name}</span> },
            { h: "Đường dẫn", w: "160px", r: (c) => <span className="text-[13px] text-a-muted">/danh-muc/{c.slug}</span> },
            { h: "Sản phẩm", w: "90px", align: "center", r: (c) => <Badge tone="info">{count(c)}</Badge> },
            { h: "Hiển thị", w: "80px", align: "center", r: (c) => sw(c.visible, () => toggle(c, "visible")) },
            { h: "Menu", w: "70px", align: "center", r: (c) => sw(c.showInMenu, () => toggle(c, "showInMenu")) },
            { h: "", w: "90px", align: "right", r: (c) => <div className="flex gap-0.5"><Btn kind="quiet" icon={Pencil} title="Sửa" onClick={() => { setErr(""); setEdit(c); }} /><Btn kind="quiet" icon={Trash2} title="Xóa" className="text-t-bad" onClick={() => remove(c)} /></div> },
          ]}
        />
      </Card>
      <Modal open={!!edit} title={edit?.isNew ? "Thêm danh mục" : "Sửa danh mục"} onClose={() => setEdit(null)} footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={!edit?.name.trim()} onClick={save}>Lưu</Btn></>}>
        {edit && (
          <>
            <Field label="Tên danh mục"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={inputCls} /></Field>
            <Field label="Đường dẫn (để trống sẽ tự tạo)"><input value={edit.slug} onChange={(e) => { setEdit({ ...edit, slug: slugify(e.target.value) }); setErr(""); }} placeholder={slugify(edit.name)} className={inputCls} /></Field>
            <Field label="Danh mục cha">
              <select value={edit.parent ?? ""} onChange={(e) => setEdit({ ...edit, parent: e.target.value || undefined })} className={inputCls}>
                <option value="">— Không có (danh mục gốc) —</option>
                {categories.filter((c) => !c.parent && c.id !== edit.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            {err && <span className="text-sm text-t-bad">{err}</span>}
          </>
        )}
      </Modal>
    </>
  );
}

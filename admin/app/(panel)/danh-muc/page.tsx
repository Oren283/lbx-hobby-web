"use client";
import { useState } from "react";
import { FolderPlus, FolderTree, Pencil, Plus, Trash2 } from "lucide-react";
import { MAX_CATEGORY_DEPTH, categoryTree, flattenCategories, type Category } from "@/lib/data";
import { slugify } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Table, Thumb, inputCls } from "@/components/ui";
import { ImagePicker } from "@/components/ImagePicker";

export default function CategoriesPage() {
  const { categories, products, saveCategory, toggleCategory, deleteCategory } = useAdmin();
  const [edit, setEdit] = useState<(Category & { isNew?: boolean }) | null>(null);
  const [err, setErr] = useState("");
  const [listErr, setListErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<Category | null>(null);
  // Hiển thị dạng cây nhiều cấp: cha rồi tới con cháu
  const tree = flattenCategories(categories);
  const ordered = tree.map((t) => t.c);
  const depthOf = new Map(tree.map((t) => [t.c.id, t.depth]));
  /** Ô chọn cha: bỏ chính nó + con cháu của nó, và các danh mục đã ở cấp cuối (server kiểm tra lại độ sâu của cả nhánh). */
  const parentOptions = (self: Category) => {
    const below = self.id ? new Set(categoryTree(self.slug, categories)) : new Set<string>();
    return tree.filter(({ c, depth }) => !below.has(c.slug) && depth < MAX_CATEGORY_DEPTH - 1);
  };
  const count = (c: Category) => products.filter((p) => categoryTree(c.slug, categories).includes(p.category)).length;

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    const e = await saveCategory(
      { name: edit.name.trim(), slug: edit.slug || undefined, parent: edit.parent ?? null, image: edit.image ?? "", description: (edit.description ?? "").trim(), visible: edit.visible, showInMenu: edit.showInMenu, showOnHome: edit.showOnHome },
      edit.isNew ? null : edit.id,
    );
    setBusy(false);
    setErr(e ?? "");
    if (!e) setEdit(null);
  };
  const remove = async (c: Category) => {
    setBusy(true);
    const e = await deleteCategory(c.id); // server trả 409 IN_USE nếu còn sản phẩm / danh mục con
    setBusy(false);
    setListErr(e ?? "");
    setDel(null);
  };
  const toggle = async (c: Category, k: "visible" | "showInMenu" | "showOnHome") => setListErr((await toggleCategory(c, k)) ?? "");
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
        right={<Btn kind="primary" icon={Plus} onClick={() => { setErr(""); setEdit({ id: "", slug: "", name: "", visible: true, showInMenu: true, showOnHome: true, isNew: true }); }}>Thêm danh mục</Btn>}
      />
      <Card>
        {listErr && <span role="alert" className="text-sm text-t-bad">{listErr}</span>}
        <Table
          minWidth={850}
          rows={ordered}
          cols={[
            { h: "Tên danh mục", r: (c) => <span className={`flex items-center gap-2 ${c.parent ? "text-a-muted" : "font-medium"}`} style={{ paddingLeft: (depthOf.get(c.id) ?? 0) * 24 }}>{c.parent ? "└" : <FolderTree size={16} />}{c.image && <Thumb s={32} src={c.image} alt="" />} {c.name}</span> },
            { h: "Đường dẫn", w: "160px", r: (c) => <span className="text-[13px] text-a-muted">/danh-muc/{c.slug}</span> },
            { h: "Sản phẩm", w: "90px", align: "center", r: (c) => <Badge tone="info">{count(c)}</Badge> },
            { h: "Hiển thị", w: "80px", align: "center", r: (c) => sw(c.visible, () => toggle(c, "visible")) },
            { h: "Menu", w: "70px", align: "center", r: (c) => sw(c.showInMenu, () => toggle(c, "showInMenu")) },
            { h: "Trang chủ", w: "90px", align: "center", r: (c) => <span title="Block sản phẩm của danh mục trên trang chủ (độc lập với Menu)">{sw(c.showOnHome, () => toggle(c, "showOnHome"))}</span> },
            { h: "", w: "120px", align: "right", r: (c) => <div className="flex justify-end gap-0.5">{(depthOf.get(c.id) ?? 0) < MAX_CATEGORY_DEPTH - 1 && <Btn kind="quiet" icon={FolderPlus} title="Thêm danh mục con" onClick={() => { setErr(""); setEdit({ id: "", slug: "", name: "", parent: c.id, visible: true, showInMenu: true, showOnHome: false, isNew: true }); }} />}<Btn kind="quiet" icon={Pencil} title="Sửa" onClick={() => { setErr(""); setEdit(c); }} /><Btn kind="quiet" icon={Trash2} title="Xóa" className="text-t-bad" onClick={() => setDel(c)} /></div> },
          ]}
        />
      </Card>
      <Modal open={!!edit} title={edit?.isNew ? "Thêm danh mục" : "Sửa danh mục"} onClose={() => setEdit(null)} footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={busy || !edit?.name.trim()} onClick={save}>Lưu</Btn></>}>
        {edit && (
          <>
            <Field label="Tên danh mục"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={inputCls} /></Field>
            <Field label="Đường dẫn (để trống sẽ tự tạo)"><input value={edit.slug} onChange={(e) => { setEdit({ ...edit, slug: slugify(e.target.value) }); setErr(""); }} placeholder={slugify(edit.name)} className={inputCls} /></Field>
            <Field label="Ảnh danh mục (hiện ở ô danh mục và ô thương hiệu trên website)">
              <ImagePicker value={edit.image ?? ""} onChange={(image) => setEdit((e) => (e ? { ...e, image } : e))} label="ảnh danh mục" />
            </Field>
            <Field label="Mô tả danh mục (hiện đầu trang danh mục; **chữ đậm**, xuống dòng được giữ nguyên)">
              <textarea value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} rows={6} maxLength={5000} className={inputCls} />
            </Field>
            <Field label="Danh mục cha">
              <select value={edit.parent ?? ""} onChange={(e) => setEdit({ ...edit, parent: e.target.value || undefined })} className={inputCls}>
                <option value="">— Không có (danh mục gốc) —</option>
                {parentOptions(edit).map(({ c, depth }) => <option key={c.id} value={c.id}>{"  ".repeat(depth) + (depth ? "└ " : "")}{c.name}</option>)}
              </select>
            </Field>
            <div className="flex flex-col gap-2">
              {([["visible", "Hiển thị trên website"], ["showInMenu", "Hiện trên menu"], ["showOnHome", "Hiện block sản phẩm trên trang chủ (kể cả khi ẩn khỏi menu)"]] as const).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.checked })} className="size-4 accent-brand" />
                  {label}
                </label>
              ))}
            </div>
            {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
          </>
        )}
      </Modal>
      <Modal
        open={!!del}
        title={`Xóa danh mục “${del?.name ?? ""}”?`}
        onClose={() => setDel(null)}
        width={440}
        footer={<><Btn onClick={() => setDel(null)}>Không</Btn><Btn kind="danger" disabled={busy} onClick={() => del && remove(del)}>Xóa</Btn></>}
      >
        <span className="text-sm text-a-muted">Danh mục còn sản phẩm hoặc danh mục con sẽ không xóa được.</span>
      </Modal>
    </>
  );
}

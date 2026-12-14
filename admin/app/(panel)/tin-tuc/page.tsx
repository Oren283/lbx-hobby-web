"use client";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { Post } from "@/lib/data";
import { nowVN, slugify, vnToIso } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { ImagePicker } from "@/components/ImagePicker";
import { PostEditor } from "@/components/PostEditor";
import { Badge, Btn, Card, Field, Modal, PageHead, Search, Table, Thumb, inputCls } from "@/components/ui";

type Draft = Post & { orig: string | null; bodyText: string };

export default function NewsPage() {
  const { posts, savePost, deletePost, user } = useAdmin();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Draft | null>(null);
  const [del, setDel] = useState<Post | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const rows = posts.filter((p) => !q || p.title.toLowerCase().includes(q.toLowerCase()));
  const open = (d: Draft) => {
    setErr("");
    setEdit(d);
  };
  const save = async () => {
    if (!edit) return;
    const publishAt = vnToIso(edit.date);
    if (!publishAt) return setErr("Ngày đăng không hợp lệ (dd/mm/yyyy hoặc dd/mm/yyyy hh:mm).");
    // Chỉ gửi ngày đăng khi tạo mới hoặc khi đổi ngày / trạng thái; nếu không, bài "Lên lịch" đã tới giờ sẽ bị server từ chối khi sửa nội dung
    const orig = edit.orig ? posts.find((p) => p.slug === edit.orig) : undefined;
    const sendDate = !orig || orig.date !== edit.date || orig.status !== edit.status;
    setBusy(true);
    const e = await savePost(
      {
        title: edit.title.trim(),
        slug: edit.slug || undefined, // trống → server tạo từ tiêu đề
        excerpt: edit.excerpt.trim(),
        cover: edit.cover ?? "",
        body: edit.bodyText.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean),
        status: edit.status,
        publishAt: sendDate ? publishAt : undefined,
      },
      edit.orig,
    );
    setBusy(false);
    setErr(e ?? "");
    if (!e) setEdit(null);
  };
  const remove = async () => {
    if (!del) return;
    setBusy(true);
    const e = await deletePost(del.slug);
    setBusy(false);
    setErr(e ?? "");
    if (!e) setDel(null);
  };
  return (
    <>
      <PageHead
        title="Tin tức"
        sub={`${posts.length} bài viết`}
        right={<Btn kind="primary" icon={Plus} onClick={() => open({ orig: null, slug: "", title: "", excerpt: "", date: nowVN(), body: [], bodyText: "", status: "Nháp", author: user?.name ?? "" })}>Viết bài</Btn>}
      />
      <Card>
        <Search value={q} onChange={setQ} placeholder="Tiêu đề bài viết" />
        <Table
          minWidth={820}
          rows={rows}
          onRow={(p) => open({ ...p, orig: p.slug, bodyText: p.body.join("\n\n") })}
          cols={[
            { h: "Bài viết", r: (p) => <div className="flex items-center gap-3"><Thumb s={52} src={p.cover} /><div className="flex min-w-0 flex-col"><span className="line-clamp-2 font-medium">{p.title}</span><span className="truncate text-[13px] text-a-muted">{p.excerpt}</span></div></div> },
            { h: "Tác giả", w: "120px", r: (p) => p.author },
            { h: "Ngày", w: "110px", r: (p) => <span className="text-[13px] text-a-muted">{p.date.slice(0, 10)}</span> },
            { h: "Trạng thái", w: "110px", r: (p) => <Badge>{p.status}</Badge> },
            {
              h: "", w: "90px", align: "right",
              r: (p) => (
                <div onClick={(e) => e.stopPropagation()} className="flex gap-0.5">
                  <Btn kind="quiet" icon={Pencil} title="Sửa" onClick={() => open({ ...p, orig: p.slug, bodyText: p.body.join("\n\n") })} />
                  <Btn kind="quiet" icon={Trash2} title="Xóa" className="text-t-bad" onClick={() => { setErr(""); setDel(p); }} />
                </div>
              ),
            },
          ]}
        />
      </Card>
      <Modal open={!!edit} title={edit?.orig ? "Sửa bài viết" : "Viết bài mới"} onClose={() => setEdit(null)} width={860} footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={busy || !edit?.title.trim()} onClick={save}>Lưu</Btn></>}>
        {edit && (
          <>
            <Field label="Tiêu đề"><input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} className={inputCls} /></Field>
            <Field label="Tóm tắt"><input value={edit.excerpt} onChange={(e) => setEdit({ ...edit, excerpt: e.target.value })} className={inputCls} /></Field>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-a-muted">Ảnh bìa</span>
              <ImagePicker value={edit.cover ?? ""} onChange={(cover) => setEdit((d) => d && { ...d, cover })} label="ảnh bìa" />
            </div>
            <PostEditor value={edit.bodyText} onChange={(bodyText) => setEdit((d) => d && { ...d, bodyText })} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={edit.status === "Lên lịch" ? "Đăng lúc (dd/mm/yyyy hh:mm)" : "Ngày đăng"}><input value={edit.date} onChange={(e) => { setEdit({ ...edit, date: e.target.value }); setErr(""); }} className={inputCls} /></Field>
              <Field label="Trạng thái">
                <select value={edit.status} onChange={(e) => { setEdit({ ...edit, status: e.target.value as Post["status"] }); setErr(""); }} className={inputCls}>
                  <option>Nháp</option><option>Lên lịch</option><option>Đã đăng</option>
                </select>
              </Field>
              <Field label="Đường dẫn"><input value={edit.slug} placeholder={slugify(slugify(edit.title).slice(0, 60))} onChange={(e) => { setEdit({ ...edit, slug: slugify(e.target.value) }); setErr(""); }} className={inputCls} /></Field>
            </div>
            {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
          </>
        )}
      </Modal>
      <Modal
        open={!!del}
        title="Xóa bài viết?"
        onClose={() => setDel(null)}
        width={440}
        footer={<><Btn onClick={() => setDel(null)}>Không</Btn><Btn kind="danger" disabled={busy} onClick={remove}>Xóa</Btn></>}
      >
        <span className="text-sm text-a-muted">“{del?.title}” sẽ bị xóa khỏi website. Nếu chỉ muốn tạm ẩn, chuyển trạng thái sang “Nháp”.</span>
        {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      </Modal>
    </>
  );
}

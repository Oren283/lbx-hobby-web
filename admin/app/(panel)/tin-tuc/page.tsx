"use client";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { Post } from "@/lib/data";
import { slugify } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Search, Table, Thumb, inputCls } from "@/components/ui";

type Draft = Post & { orig: string | null; bodyText: string };

export default function NewsPage() {
  const { posts, setPosts, audit, user } = useAdmin();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Draft | null>(null);
  const rows = posts.filter((p) => !q || p.title.toLowerCase().includes(q.toLowerCase()));
  const save = () => {
    if (!edit) return;
    const { orig, bodyText, ...p } = edit;
    const post: Post = { ...p, slug: p.slug || slugify(p.title).slice(0, 60), body: bodyText.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean) };
    setPosts((l) => (orig ? l.map((x) => (x.slug === orig ? post : x)) : [post, ...l]));
    audit(orig ? "Cập nhật bài viết" : "Thêm bài viết", "Tin tức", post.title.slice(0, 60));
    setEdit(null);
  };
  return (
    <>
      <PageHead
        title="Tin tức"
        sub={`${posts.length} bài viết`}
        right={<Btn kind="primary" icon={Plus} onClick={() => setEdit({ orig: null, slug: "", title: "", excerpt: "", date: new Date().toLocaleDateString("vi-VN"), body: [], bodyText: "", status: "Nháp", author: user?.name ?? "" })}>Viết bài</Btn>}
      />
      <Card>
        <Search value={q} onChange={setQ} placeholder="Tiêu đề bài viết" />
        <Table
          minWidth={820}
          rows={rows}
          onRow={(p) => setEdit({ ...p, orig: p.slug, bodyText: p.body.join("\n\n") })}
          cols={[
            { h: "Bài viết", r: (p) => <div className="flex items-center gap-3"><Thumb s={52} /><div className="flex min-w-0 flex-col"><span className="line-clamp-2 font-medium">{p.title}</span><span className="truncate text-[13px] text-a-muted">{p.excerpt}</span></div></div> },
            { h: "Tác giả", w: "120px", r: (p) => p.author },
            { h: "Ngày", w: "110px", r: (p) => <span className="text-[13px] text-a-muted">{p.date}</span> },
            { h: "Trạng thái", w: "110px", r: (p) => <Badge>{p.status}</Badge> },
            {
              h: "", w: "90px", align: "right",
              r: (p) => (
                <div onClick={(e) => e.stopPropagation()} className="flex gap-0.5">
                  <Btn kind="quiet" icon={Pencil} title="Sửa" onClick={() => setEdit({ ...p, orig: p.slug, bodyText: p.body.join("\n\n") })} />
                  <Btn kind="quiet" icon={Trash2} title="Xóa" className="text-t-bad" onClick={() => { setPosts((l) => l.filter((x) => x.slug !== p.slug)); audit("Xóa bài viết", "Tin tức", p.title.slice(0, 60)); }} />
                </div>
              ),
            },
          ]}
        />
      </Card>
      <Modal open={!!edit} title={edit?.orig ? "Sửa bài viết" : "Viết bài mới"} onClose={() => setEdit(null)} width={760} footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={!edit?.title.trim()} onClick={save}>Lưu</Btn></>}>
        {edit && (
          <>
            <Field label="Tiêu đề"><input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} className={inputCls} /></Field>
            <Field label="Tóm tắt"><input value={edit.excerpt} onChange={(e) => setEdit({ ...edit, excerpt: e.target.value })} className={inputCls} /></Field>
            <Field label="Nội dung (cách đoạn bằng một dòng trống)"><textarea rows={8} value={edit.bodyText} onChange={(e) => setEdit({ ...edit, bodyText: e.target.value })} className={`${inputCls} h-auto py-2 leading-6`} /></Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Ngày đăng"><input value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} className={inputCls} /></Field>
              <Field label="Trạng thái">
                <select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Post["status"] })} className={inputCls}>
                  <option>Nháp</option><option>Lên lịch</option><option>Đã đăng</option>
                </select>
              </Field>
              <Field label="Đường dẫn"><input value={edit.slug} placeholder={slugify(edit.title).slice(0, 60)} onChange={(e) => setEdit({ ...edit, slug: slugify(e.target.value) })} className={inputCls} /></Field>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

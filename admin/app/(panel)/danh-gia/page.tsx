"use client";
import { useState } from "react";
import { Check, EyeOff, MessageSquareReply, Star, Trash2 } from "lucide-react";
import type { Review } from "@/lib/data";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Tabs, inputCls } from "@/components/ui";

type T = "all" | Review["status"];

export default function ReviewsPage() {
  const { reviews, setReviews, products, audit } = useAdmin();
  const [tab, setTab] = useState<T>("Chờ duyệt");
  const [reply, setReply] = useState<{ id: number; text: string } | null>(null);
  const rows = reviews.filter((r) => tab === "all" || r.status === tab);
  const patch = (id: number, p: Partial<Review>, action: string) => {
    setReviews((l) => l.map((r) => (r.id === id ? { ...r, ...p } : r)));
    const r = reviews.find((x) => x.id === id);
    audit(action, "Đánh giá", `${r?.user} · ${r?.star}★ · ${r?.sku}`);
  };
  const count = (s: Review["status"]) => reviews.filter((r) => r.status === s).length;
  return (
    <>
      <PageHead title="Đánh giá" sub="Chỉ đánh giá “Đã duyệt” mới hiển thị công khai và được tính vào điểm trung bình" />
      <Card>
        <Tabs<T>
          items={[["Chờ duyệt", "Chờ duyệt", count("Chờ duyệt")], ["Đã duyệt", "Đã duyệt", count("Đã duyệt")], ["Ẩn", "Đã ẩn", count("Ẩn")], ["all", "Tất cả", reviews.length]]}
          value={tab}
          onChange={setTab}
        />
        {rows.length === 0 && <p className="py-8 text-center text-sm text-a-muted">Không có đánh giá.</p>}
        {rows.map((r) => (
          <div key={r.id} className="flex flex-col gap-2 border-b border-a-line pb-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-full bg-a-hover text-[13px] font-semibold">{r.user[0]}</span>
              <span className="text-sm font-semibold">{r.user}</span>
              <span className="flex">{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={14} className={i <= r.star ? "fill-hobby text-hobby" : "text-a-muted"} />)}</span>
              <Badge>{r.status}</Badge>
              <span className="text-xs text-a-muted">{r.t}</span>
              <div className="ml-auto flex gap-1">
                {r.status !== "Đã duyệt" && <Btn icon={Check} onClick={() => patch(r.id, { status: "Đã duyệt" }, "Duyệt đánh giá")}>Duyệt</Btn>}
                {r.status !== "Ẩn" && <Btn icon={EyeOff} onClick={() => patch(r.id, { status: "Ẩn" }, "Ẩn đánh giá")}>Ẩn</Btn>}
                <Btn icon={MessageSquareReply} onClick={() => setReply({ id: r.id, text: r.reply })}>Phản hồi</Btn>
                <Btn kind="quiet" icon={Trash2} title="Xóa" className="text-t-bad" onClick={() => { setReviews((l) => l.filter((x) => x.id !== r.id)); audit("Xóa đánh giá", "Đánh giá", `${r.user} · ${r.sku}`); }} />
              </div>
            </div>
            <span className="text-[13px] text-a-muted">Sản phẩm: {products.find((p) => p.sku === r.sku)?.name ?? r.sku}</span>
            <p className="text-sm">{r.text}</p>
            {r.reply && <div className="ml-4 rounded-md bg-a-hover px-3 py-2 text-[13px]"><b className="text-brand">LBX HOBBY phản hồi:</b> {r.reply}</div>}
          </div>
        ))}
      </Card>
      <Modal
        open={!!reply}
        title="Phản hồi đánh giá"
        onClose={() => setReply(null)}
        footer={<><Btn onClick={() => setReply(null)}>Hủy</Btn><Btn kind="primary" onClick={() => { if (reply) patch(reply.id, { reply: reply.text.trim() }, "Phản hồi đánh giá"); setReply(null); }}>Lưu</Btn></>}
      >
        {reply && <Field label="Nội dung"><textarea rows={4} value={reply.text} onChange={(e) => setReply({ ...reply, text: e.target.value })} className={`${inputCls} h-auto py-2`} /></Field>}
      </Modal>
    </>
  );
}

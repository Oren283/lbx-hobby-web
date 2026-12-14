"use client";
import { useEffect, useState } from "react";
import { Eye, EyeOff, MessageSquareReply, Star } from "lucide-react";
import type { Review } from "@/lib/data";
import { useAdmin } from "@/lib/store";
import { Badge, Btn, Card, Field, Modal, PageHead, Tabs, inputCls } from "@/components/ui";

type T = "all" | Review["status"];

export default function ReviewsPage() {
  const { reviews, refreshReviews, updateReview } = useAdmin();
  const [tab, setTab] = useState<T>("all");
  const [reply, setReply] = useState<{ id: string; text: string } | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // Khách gửi đánh giá bất cứ lúc nào: tải lại khi mở trang và mỗi 30 giây
  useEffect(() => {
    refreshReviews();
    const t = setInterval(refreshReviews, 30_000);
    return () => clearInterval(t);
  }, [refreshReviews]);
  const rows = reviews.filter((r) => tab === "all" || r.status === tab);
  // Server ghi nhật ký và tính lại điểm trung bình của sản phẩm
  const act = async (fn: () => Promise<string | null>) => {
    setBusy(true);
    const e = await fn();
    setBusy(false);
    setErr(e ?? "");
    return !e;
  };
  const count = (s: Review["status"]) => reviews.filter((r) => r.status === s).length;
  return (
    <>
      <PageHead title="Đánh giá" sub="Đánh giá hiện ngay khi khách gửi. Đánh giá bị ẩn không hiển thị và không tính vào điểm trung bình" />
      <Card>
        <Tabs<T>
          items={[["all", "Tất cả", reviews.length], ["Đang hiện", "Đang hiện", count("Đang hiện")], ["Ẩn", "Đã ẩn", count("Ẩn")]]}
          value={tab}
          onChange={setTab}
        />
        {err && !reply && <span role="alert" className="text-sm text-t-bad">{err}</span>}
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
                {r.status === "Ẩn" && <Btn icon={Eye} disabled={busy} onClick={() => act(() => updateReview(r.id, { status: "Đang hiện" }))}>Hiện lại</Btn>}
                {r.status !== "Ẩn" && <Btn icon={EyeOff} disabled={busy} onClick={() => act(() => updateReview(r.id, { status: "Ẩn" }))}>Ẩn</Btn>}
                <Btn icon={MessageSquareReply} onClick={() => { setErr(""); setReply({ id: r.id, text: r.reply }); }}>Phản hồi</Btn>
              </div>
            </div>
            <span className="text-[13px] text-a-muted">Sản phẩm: {r.productName ?? r.sku}{r.email && ` · ${r.email}`}</span>
            <p className="text-sm">{r.text}</p>
            {r.reply && <div className="ml-4 rounded-md bg-a-hover px-3 py-2 text-[13px]"><b className="text-brand">LBX HOBBY phản hồi:</b> {r.reply}</div>}
          </div>
        ))}
      </Card>
      <Modal
        open={!!reply}
        title="Phản hồi đánh giá"
        onClose={() => setReply(null)}
        footer={<><Btn onClick={() => setReply(null)}>Hủy</Btn><Btn kind="primary" disabled={busy} onClick={async () => { if (reply && (await act(() => updateReview(reply.id, { reply: reply.text.trim() })))) setReply(null); }}>Lưu</Btn></>}
      >
        {reply && <Field label="Nội dung"><textarea rows={4} value={reply.text} onChange={(e) => setReply({ ...reply, text: e.target.value })} className={`${inputCls} h-auto py-2`} /></Field>}
        {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      </Modal>
    </>
  );
}

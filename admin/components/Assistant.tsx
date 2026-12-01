"use client";
import { useEffect, useRef, useState } from "react";
import { Loader, Minus, RotateCcw, Send, Sparkles } from "lucide-react";
import { ROLES, type AdminPage } from "@/lib/data";
import { cx } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Btn, inputCls } from "./ui";

type Msg = { role: "user" | "assistant"; content: string };

const QUICK: [AdminPage, string][] = [
  ["dashboard", "Doanh thu 7 ngày qua thế nào?"],
  ["orders", "Đơn nào đang chờ xác nhận?"],
  ["products", "Sản phẩm nào cần nhập thêm?"],
  ["reviews", "Soạn phản hồi cho đánh giá chờ duyệt"],
  ["news", "Gợi ý 3 tiêu đề tin tức tuần này"],
];

/** CHỈ LÀ GIAO DIỆN: chưa nối AI. Khi gắn AI thật, thay hàm này bằng lời gọi API. */
const mockReply = (): Msg => ({ role: "assistant", content: "Đây là bản giao diện thử, trợ lý chưa được nối AI nên chưa tra cứu được dữ liệu." });

export function Assistant() {
  const { user, can } = useAdmin();
  const [show, setShow] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [msgs, busy, show]);
  if (!user) return null;

  const send = (value = text) => {
    const q = value.trim();
    if (!q || busy) return;
    setText("");
    setMsgs((m) => [...m, { role: "user", content: q }]);
    setBusy(true);
    timer.current = setTimeout(() => {
      setMsgs((m) => [...m, mockReply()]);
      setBusy(false);
    }, 600);
  };
  const reset = () => {
    clearTimeout(timer.current);
    setMsgs([]);
    setBusy(false);
  };

  if (!show)
    return (
      <button onClick={() => setShow(true)} className="fixed bottom-5 right-5 z-[38] flex h-12 items-center gap-2 rounded-full bg-brand pl-3.5 pr-[18px] text-sm font-medium text-white shadow-[0_8px_24px_rgba(0,0,0,0.22)]">
        <Sparkles size={20} />
        Trợ lý AI
      </button>
    );

  const bubble = "max-w-[86%] whitespace-pre-wrap break-words border px-[13px] py-[9px] text-sm leading-normal";
  const botBubble = "self-start rounded-[14px] rounded-bl-sm border-a-line bg-a-surface text-a-ink";
  return (
    <div role="dialog" aria-label="Trợ lý LBX" className="fixed bottom-3 right-3 z-[38] flex h-[600px] max-h-[calc(100dvh-40px)] w-[400px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[14px] border border-a-line bg-a-bg shadow-[0_18px_48px_rgba(0,0,0,0.25)] md:bottom-5 md:right-5">
      <div className="flex items-center gap-2.5 border-b border-a-line bg-a-surface py-3 pl-3.5 pr-2.5">
        <span className="flex size-[34px] items-center justify-center rounded-full bg-t-bad/13 text-brand"><Sparkles size={18} /></span>
        <div className="flex flex-1 flex-col">
          <span className="text-[15px] font-semibold">Trợ lý LBX</span>
          <span className="text-xs text-a-muted">Theo quyền: {ROLES[user.role].label} · chỉ đọc dữ liệu</span>
        </div>
        <Btn kind="quiet" icon={RotateCcw} title="Cuộc trò chuyện mới" onClick={reset} />
        <Btn kind="quiet" icon={Minus} title="Thu nhỏ" onClick={() => setShow(false)} />
      </div>

      <div ref={listRef} aria-live="polite" className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3.5">
        <div className={cx(bubble, botBubble)}>Chào {user.name}! Mình là Trợ lý LBX. Mình có thể tổng hợp doanh thu, tìm đơn hàng, báo hàng sắp hết, soạn phản hồi đánh giá hoặc mô tả sản phẩm.</div>
        {msgs.map((m, i) => (
          <div key={i} className={cx(bubble, m.role === "user" ? "self-end rounded-[14px] rounded-br-sm border-brand bg-brand text-white" : botBubble)}>{m.content}</div>
        ))}
        {busy && (
          <div className={cx(bubble, botBubble, "flex items-center gap-2 text-a-muted")}>
            <Loader size={14} className="animate-spin" />
            Đang tra cứu dữ liệu…
          </div>
        )}
        {msgs.length === 0 && !busy && (
          <div className="mt-1 flex flex-col gap-1.5">
            {QUICK.filter(([page]) => can(page)).slice(0, 4).map(([, q]) => (
              <button key={q} onClick={() => send(q)} className="rounded-lg border border-a-line bg-a-surface px-3 py-2 text-left text-[13px] text-a-link">{q}</button>
            ))}
          </div>
        )}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2 border-t border-a-line bg-a-surface p-2.5">
        <textarea
          value={text}
          rows={1}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
          placeholder="Hỏi về doanh thu, đơn hàng, tồn kho…"
          aria-label="Câu hỏi cho trợ lý"
          className={cx(inputCls, "h-10 resize-none py-2")}
        />
        <Btn kind="primary" type="submit" icon={Send} title="Gửi" disabled={!text.trim() || busy} className="h-10" />
      </form>
    </div>
  );
}

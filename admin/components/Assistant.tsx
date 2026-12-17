"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDown, BookOpen, Box, Calculator, CalendarClock, ClipboardList, CreditCard, Flame, History, Loader, Maximize2, MessageSquareReply,
  Minimize2, Minus, Newspaper, PenLine, RotateCcw, Search, Send, ShieldAlert, Sparkles, Tag, TrendingUp, type LucideIcon,
} from "lucide-react";
import type { AssistantBlock } from "@/lib/remote";
import { AssistantBlocks, ReplyText } from "./AssistantBlocks";
import { ROLES, type AdminPage } from "@/lib/data";
import { cx } from "@/lib/format";
import { useAdmin } from "@/lib/store";
import { Btn } from "./ui";

type Msg = { role: "user" | "assistant"; content: string; blocks?: AssistantBlock[]; error?: boolean };

/**
 * Thẻ gợi ý ở màn chào, chỉ hiện thẻ mà vai trò mở được (ít nhất một trang trong `pages`, khớp công cụ của server,
 * API.md §7 trợ lý). `ask`: gửi ngay; `fill`: điền sẵn vào ô nhập để gõ nốt.
 */
const STARTERS: { pages: AdminPage[]; icon: LucideIcon; label: string; ask?: string; fill?: string }[] = [
  { pages: ["dashboard"], icon: TrendingUp, label: "Kinh doanh hôm nay", ask: "Hôm nay cửa hàng kinh doanh thế nào?" },
  { pages: ["dashboard"], icon: TrendingUp, label: "Doanh thu theo tháng", ask: "Doanh thu 6 tháng gần đây thế nào?" },
  { pages: ["orders"], icon: ClipboardList, label: "Đơn cần ưu tiên", ask: "Đơn nào cần ưu tiên xử lý?" },
  { pages: ["orders"], icon: Search, label: "Tìm đơn hàng", fill: "Tìm đơn hàng " },
  { pages: ["products", "inventory"], icon: Box, label: "Hàng cần nhập", ask: "Sản phẩm nào cần nhập thêm?" },
  { pages: ["dashboard"], icon: Flame, label: "Top bán chạy tháng", ask: "Top 5 sản phẩm bán chạy tháng này?" },
  { pages: ["payments"], icon: CreditCard, label: "Thanh toán hôm nay", ask: "Kiểm tra tình hình thanh toán hôm nay." },
  { pages: ["preorders"], icon: CalendarClock, label: "Hàng Pre-order", ask: "Tổng hợp tình hình hàng Pre-order." },
  { pages: ["products", "inventory", "promos"], icon: Tag, label: "Flash sale hôm nay", ask: "Flash Sale hôm nay bán được bao nhiêu?" },
  { pages: ["promos"], icon: Tag, label: "Mã giảm giá", ask: "Có mã giảm giá nào đang hoạt động?" },
  { pages: ["products", "inventory"], icon: Calculator, label: "Phân tích giá bán", fill: "Nếu giảm giá 10% sản phẩm " },
  { pages: ["products"], icon: PenLine, label: "Viết mô tả sản phẩm", fill: "Viết mô tả ngắn cho sản phẩm " },
  { pages: ["reviews"], icon: MessageSquareReply, label: "Phản hồi đánh giá", ask: "Soạn phản hồi cho đánh giá chưa trả lời" },
  { pages: ["news"], icon: Newspaper, label: "Ý tưởng tin tức", ask: "Gợi ý 3 tiêu đề tin tức tuần này" },
  { pages: ["audit"], icon: History, label: "Nhật ký hôm nay", ask: "Hôm nay nhân viên đã làm gì?" },
  { pages: ["audit"], icon: ShieldAlert, label: "Hoạt động bất thường", ask: "Có hoạt động bất thường không?" },
  { pages: ["chatbot"], icon: Sparkles, label: "Chatbot hôm nay", ask: "Hôm nay chatbot có bao nhiêu hội thoại?" },
  { pages: ["profile"], icon: BookOpen, label: "Hướng dẫn sử dụng", fill: "Làm sao " },
];

export function Assistant() {
  const { user, can, askAssistant } = useAdmin();
  const [show, setShow] = useState(false);
  const [wide, setWide] = useState(false); // khung mở rộng
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const chatId = useRef(0); // đổi khi bắt đầu cuộc trò chuyện mới, để bỏ câu trả lời cũ
  const toBottom = (smooth = false) => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  useEffect(() => {
    // Màn chào đứng ở đầu; đang trò chuyện thì cuộn xuống tin mới nhất
    if (msgs.length === 0 && !busy) listRef.current?.scrollTo({ top: 0 });
    else toBottom();
  }, [msgs, busy, show, wide]);
  if (!user) return null;

  const send = async (value = text) => {
    const q = value.trim();
    if (!q || busy) return;
    const history: Msg[] = [...msgs.filter((m) => !m.error), { role: "user", content: q }];
    const id = chatId.current;
    setText("");
    setMsgs(history);
    setBusy(true);
    // Chỉ gửi chữ (không gửi khối giao diện); lịch sử chỉ nằm trong bộ nhớ trình duyệt, server không lưu nội dung
    const r = await askAssistant(history.slice(-12).map(({ role, content }) => ({ role, content })));
    if (id !== chatId.current) return;
    setMsgs((m) => [...m, "reply" in r ? { role: "assistant", content: r.reply, blocks: r.blocks } : { role: "assistant", content: r.error, error: true }]);
    setBusy(false);
  };
  const reset = () => {
    chatId.current++;
    setMsgs([]);
    setBusy(false);
  };
  const fill = (value: string) => {
    setText(value);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(value.length, value.length);
    });
  };
  const onScroll = () => {
    const el = listRef.current;
    if (el) setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  };

  if (!show)
    return (
      <button onClick={() => setShow(true)} className="fixed bottom-5 right-5 z-[38] flex h-12 items-center gap-2 rounded-full bg-brand pl-3.5 pr-[18px] text-sm font-medium text-white shadow-[0_8px_24px_rgba(0,0,0,0.22)]">
        <Sparkles size={20} />
        Trợ lý AI
      </button>
    );

  const starters = STARTERS.filter((s) => s.pages.some((p) => can(p)));
  const welcome = msgs.length === 0;
  const bubble = "max-w-[86%] whitespace-pre-wrap break-words border px-[13px] py-[9px] text-sm leading-normal";
  const botBubble = "self-start rounded-[14px] rounded-bl-sm border-a-line bg-a-surface text-a-ink";
  return (
    <div
      role="dialog"
      aria-label="Trợ lý LBX"
      className={cx(
        "fixed bottom-3 right-3 z-[38] flex max-h-[calc(100dvh-40px)] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[14px] border border-a-line bg-a-bg shadow-[0_18px_48px_rgba(0,0,0,0.25)] md:bottom-5 md:right-5",
        wide ? "h-[760px] w-[760px]" : "h-[620px] w-[420px]",
      )}
    >
      <div className="flex items-center gap-2.5 border-b border-a-line bg-a-surface py-3 pl-3.5 pr-2.5">
        <span className="flex size-[34px] items-center justify-center rounded-full bg-t-bad/13 text-brand"><Sparkles size={18} /></span>
        <div className="flex flex-1 flex-col">
          <span className="text-[15px] font-semibold">Trợ lý LBX</span>
          <span className="text-xs text-a-muted">Theo quyền: {ROLES[user.role].label} · chỉ đọc · không lưu lịch sử</span>
        </div>
        {!welcome && <Btn kind="quiet" icon={RotateCcw} title="Cuộc trò chuyện mới" onClick={reset} />}
        <Btn kind="quiet" icon={wide ? Minimize2 : Maximize2} title={wide ? "Thu hẹp" : "Mở rộng"} onClick={() => setWide((w) => !w)} className="max-md:hidden" />
        <Btn kind="quiet" icon={Minus} title="Thu nhỏ" onClick={() => setShow(false)} />
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={listRef} onScroll={onScroll} aria-live="polite" className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3.5">
          {welcome ? (
            <div className="flex flex-col gap-3">
              <p className="text-[15px] leading-[22px] text-a-ink">
                Chào {user.name}! Mình là trợ lý AI của LBX HOBBY. Mình tổng hợp doanh thu, đơn cần ưu tiên, tồn kho, thanh toán, khuyến mãi, đánh giá, nhật ký và hướng dẫn nghiệp vụ, theo đúng quyền của bạn.
              </p>
              <div className={cx("grid gap-2", wide ? "grid-cols-3" : "grid-cols-2")}>
                {starters.map(({ icon: Icon, label, ask, fill: f }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => (ask ? send(ask) : fill(f ?? ""))}
                    className="flex min-h-[78px] flex-col items-start justify-between gap-2.5 rounded-xl border border-a-line bg-a-surface p-3 text-left transition-colors hover:border-a-link"
                  >
                    <Icon size={20} className="text-a-link" />
                    <span className="text-[13px] font-medium leading-[18px] text-a-ink">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            msgs.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className={cx(bubble, "self-end rounded-[14px] rounded-br-sm border-brand bg-brand text-white")}>{m.content}</div>
              ) : m.blocks?.length ? (
                // Câu trả lời có số liệu: chiếm cả chiều ngang, chữ tóm tắt rồi thẻ / biểu đồ / bảng do server dựng
                <div key={i} className="flex w-full flex-col gap-3 rounded-[14px] border border-a-line bg-a-surface p-3 text-sm leading-normal text-a-ink">
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold"><Sparkles size={14} className="text-brand" />LBX AI Assistant</span>
                  <ReplyText text={m.content} />
                  <AssistantBlocks blocks={m.blocks} />
                </div>
              ) : (
                <div key={i} className={cx(bubble, botBubble, m.error && "text-t-bad")}><ReplyText text={m.content} /></div>
              ),
            )
          )}
          {busy && (
            <div className={cx(bubble, botBubble, "flex items-center gap-2 text-a-muted")}>
              <Loader size={14} className="animate-spin" />
              Đang tra cứu dữ liệu…
            </div>
          )}
        </div>
        {!atBottom && (
          <button type="button" onClick={() => toBottom(true)} aria-label="Cuộn xuống tin mới nhất" className="absolute bottom-2 left-1/2 flex size-9 -translate-x-1/2 items-center justify-center rounded-full border border-a-line bg-a-surface text-a-ink shadow-[0_4px_10px_rgba(0,0,0,0.18)]">
            <ArrowDown size={18} />
          </button>
        )}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="p-2.5 pt-1.5">
        <div className="flex items-center gap-1 rounded-xl border border-a-line bg-a-surface py-1 pl-3 pr-1 focus-within:border-a-link">
          <textarea
            ref={inputRef}
            value={text}
            maxLength={2000}
            rows={1}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
            placeholder="Hỏi về doanh thu, đơn hàng, tồn kho…"
            aria-label="Câu hỏi cho trợ lý"
            className="h-10 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-sm text-a-ink outline-none placeholder:text-a-muted"
          />
          <button type="submit" disabled={!text.trim() || busy} aria-label="Gửi" title="Gửi" className="flex size-9 shrink-0 items-center justify-center rounded-full text-a-link disabled:text-a-muted">
            <Send size={18} />
          </button>
        </div>
      </form>
    </div>
  );
}

"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bot, ChevronRight, MessageCircle, Minus, Send } from "lucide-react";
import type { Product } from "@/lib/data";
import { vnd, cx } from "@/lib/format";
import { ApiError } from "@/lib/api";
import { chat } from "@/lib/remote";
import { Img } from "./ui";

type Msg = { role: "user" | "assistant"; content: string; cards?: Product[] };

const GREETING: Msg = { role: "assistant", content: "Xin chào! Mình là LBX Bot 👋 Bạn đang tìm mô hình nào? Mình có thể tư vấn sản phẩm, giá, hàng order hay chính sách giao hàng." };
const QUICK = ["Gợi ý Gundam dưới 1 triệu", "Hàng order bao lâu về?", "Cửa hàng ở đâu?", "Có trả góp không?"];

/** Hỏi LBX Bot qua POST /chat; gửi kèm tối đa 12 tin gần nhất (bỏ lời chào). */
async function ask(history: Msg[], conversationId?: string): Promise<Msg & { conversationId?: string }> {
  try {
    const { reply, products, conversationId: id } = await chat(history.slice(1).slice(-12).map(({ role, content }) => ({ role, content })), conversationId);
    return { role: "assistant", content: reply, cards: products, conversationId: id };
  } catch (e) {
    const reason = e instanceof ApiError ? e.message : "Không kết nối được máy chủ.";
    return { role: "assistant", content: `${reason} Bạn có thể gọi hotline hoặc nhắn Zalo 0326186094 nhé.` };
  }
}

export function ChatBot() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([GREETING]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const convId = useRef<string>(undefined); // conversationId của POST /chat, giữ suốt phiên mở trang
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [msgs, busy, open]);

  const send = async (value = input) => {
    const text = value.trim();
    if (!text || busy) return;
    const history: Msg[] = [...msgs, { role: "user", content: text }];
    setInput("");
    setMsgs(history);
    setBusy(true);
    const { conversationId: id, ...reply } = await ask(history, convId.current);
    if (id) convId.current = id;
    setMsgs((m) => [...m, reply]);
    setBusy(false);
  };

  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="fixed bottom-4 right-3 z-[90] flex h-14 items-center gap-2.5 rounded-full bg-brand px-4 text-white shadow-float md:bottom-6 md:right-5 md:pr-[22px]" aria-label="Chat với LBX Bot">
        <MessageCircle size={24} />
        <span className="hidden text-[15px] font-medium sm:inline">Chat với LBX Bot</span>
      </button>
    );

  const bubble = "max-w-[82%] whitespace-pre-wrap break-words px-3.5 py-2.5 text-sm leading-[21px]";
  const botBubble = "self-start rounded-2xl rounded-bl-sm bg-white text-ink-800 shadow-hairline";
  return (
    <div role="dialog" aria-label="LBX Bot" className="fixed bottom-3 right-3 z-[95] flex h-[580px] max-h-[calc(100dvh-24px)] w-[380px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl bg-page shadow-[0_14px_40px_rgba(0,0,0,0.22)] md:bottom-6 md:right-5">
      <div className="flex h-16 shrink-0 items-center gap-3 bg-brand pl-4 pr-3.5 text-white">
        <span className="flex size-[38px] items-center justify-center rounded-full bg-white text-brand"><Bot size={22} /></span>
        <div className="flex flex-1 flex-col gap-1">
          <span className="text-base font-semibold leading-none">LBX Bot</span>
          <span className="text-xs leading-none text-white/85">Trợ lý AI · trả lời tức thì</span>
        </div>
        <button onClick={() => setOpen(false)} aria-label="Thu nhỏ khung chat" className="p-1.5"><Minus size={20} /></button>
      </div>

      <div ref={listRef} aria-live="polite" className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3.5">
        {msgs.map((m, i) => (
          <div key={i} className="flex flex-col gap-2.5">
            <div className={cx(bubble, m.role === "user" ? "self-end rounded-2xl rounded-br-sm bg-brand text-white" : botBubble)}>{m.content}</div>
            {m.cards?.map((p) => (
              <Link key={p.sku} href={`/san-pham/${p.slug}`} onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg bg-white p-2 shadow-hairline">
                <Img className="size-12 shrink-0 rounded-tile" icon={18} src={p.images[0]} alt={p.name} sizes="48px" />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="line-clamp-2 text-xs font-medium leading-4 text-ink-800">{p.name}</span>
                  <span className="text-[13px] font-medium leading-none text-brand">{vnd(p.price)}</span>
                </span>
                <ChevronRight size={16} className="text-gray-400" />
              </Link>
            ))}
          </div>
        ))}
        {busy && <div className={cx(bubble, botBubble, "text-gray-500")}>LBX Bot đang trả lời…</div>}
        {msgs.length === 1 && !busy && (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {QUICK.map((q) => (
              <button key={q} onClick={() => send(q)} className="rounded-2xl bg-white px-3 py-2 text-[13px] leading-none text-brand shadow-ring-brand">{q}</button>
            ))}
          </div>
        )}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex shrink-0 gap-2 border-t border-line bg-white p-2.5">
        <input value={input} maxLength={1000} onChange={(e) => setInput(e.target.value)} placeholder="Nhập câu hỏi của bạn…" aria-label="Câu hỏi của bạn" className="h-[42px] min-w-0 flex-1 rounded-full px-4 text-sm text-ink-800 shadow-hairline outline-none focus:shadow-ring-brand" />
        <button type="submit" disabled={!input.trim() || busy} aria-label="Gửi" className="flex size-[42px] shrink-0 items-center justify-center rounded-full bg-brand text-white disabled:bg-gray-400"><Send size={18} /></button>
      </form>
    </div>
  );
}

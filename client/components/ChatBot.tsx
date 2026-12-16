"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bot, ChevronRight, ImagePlus, MessageCircle, Minus, Send, X } from "lucide-react";
import type { Product } from "@/lib/data";
import { vnd, cx } from "@/lib/format";
import { ApiError } from "@/lib/api";
import { chat } from "@/lib/remote";
import { useShop } from "@/lib/store";
import { Img } from "./ui";
import { SpecTable } from "./SpecBox";
import { Lightbox } from "./Lightbox";

type Msg = { role: "user" | "assistant"; content: string; cards?: Product[]; detail?: Product; image?: string /* data URL */ };

const IMAGE_QUESTION = "Shop có mẫu nào giống ảnh này không?";

/** Thu ảnh về tối đa 768px, JPEG, để gửi nhẹ (API.md §6.8). */
async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 768 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  g.fillStyle = "white"; // PNG trong suốt không bị thành nền đen
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

const GREETING: Msg = { role: "assistant", content: "Xin chào! Mình là LBX Bot 👋 Bạn đang tìm mô hình nào? Mình có thể tư vấn sản phẩm, giá, hàng order hay chính sách giao hàng." };
const QUICK = ["Đơn hàng của tôi đến đâu rồi?", "Gợi ý Gundam dưới 1 triệu", "Hàng order bao lâu về?", "Cửa hàng ở đâu?", "Có trả góp không?"];

/** Hỏi LBX Bot qua POST /chat; gửi kèm tối đa 12 tin gần nhất (bỏ lời chào). */
async function ask(history: Msg[], conversationId?: string, orderKeys?: { code: string; key: string }[]): Promise<Msg & { conversationId?: string }> {
  try {
    const image = history.at(-1)?.image; // chỉ gửi ảnh của tin mới nhất
    const { reply, products, detail, conversationId: id } = await chat(
      // skus: thẻ sản phẩm đã hiện dưới câu trả lời, để bot hiểu "sản phẩm này" ở câu hỏi tiếp theo
      history.slice(1).slice(-12).map(({ role, content, cards, detail }) => {
        const skus = [detail?.sku, ...(cards ?? []).map((p) => p.sku)].filter((s): s is string => Boolean(s)).slice(0, 6);
        return skus.length ? { role, content, skus } : { role, content };
      }),
      conversationId,
      image ? { mimeType: "image/jpeg", data: image.slice(image.indexOf(",") + 1) } : undefined,
      orderKeys,
    );
    return { role: "assistant", content: reply, cards: products, detail, conversationId: id };
  } catch (e) {
    const reason = e instanceof ApiError ? e.message : "Không kết nối được máy chủ.";
    return { role: "assistant", content: `${reason} Bạn có thể gọi hotline hoặc nhắn Zalo 0326186094 nhé.` };
  }
}

/** Khách hỏi chi tiết sản phẩm: khung đặc điểm như trang sản phẩm, kèm ảnh (API.md §6.8 detail). */
function DetailCard({ p, onOpen }: { p: Product; onOpen: () => void }) {
  const pics = p.images.slice(0, 6);
  const [zoom, setZoom] = useState<number | null>(null); // bấm ảnh → xem phóng to (toàn bộ ảnh của sản phẩm)
  return (
    <div className="flex flex-col gap-2.5 rounded-lg bg-white p-2.5 shadow-hairline">
      {pics.length > 0 && (
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {pics.map((src, k) => (
            <button key={src} type="button" onClick={() => setZoom(k)} aria-label={`Phóng to ảnh ${k + 1}`} className={cx("shrink-0 cursor-zoom-in", k === 0 ? "size-[120px]" : "size-[58px] self-end")}>
              <Img className="size-full rounded-tile" icon={18} src={src} alt={`${p.name} – ảnh ${k + 1}`} sizes={k === 0 ? "120px" : "58px"} />
            </button>
          ))}
        </div>
      )}
      <Link href={`/san-pham/${p.slug}`} onClick={onOpen} className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 flex-col gap-1">
          <span className="line-clamp-2 text-[13px] font-semibold leading-4 text-ink-800">{p.name}</span>
          <span className="text-[13px] font-medium leading-none text-brand">{vnd(p.price)}</span>
        </span>
        <ChevronRight size={16} className="mt-0.5 shrink-0 text-gray-400" />
      </Link>
      {p.features.length > 0 && (
        <div className="flex flex-col gap-0.5 text-xs leading-[18px] text-ink-800">
          <span className="font-medium">Thông tin sản phẩm:</span>
          {p.features.map((t, k) => <span key={k}>+ {t}</span>)}
        </div>
      )}
      <SpecTable p={p} compact />
      {zoom !== null && <Lightbox pics={p.images} start={zoom} name={p.name} onClose={() => setZoom(null)} />}
    </div>
  );
}

export function ChatBot() {
  const { user, guestOrderKeys, syncSession } = useShop();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([GREETING]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [image, setImage] = useState<string>();
  const [imageError, setImageError] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const convId = useRef<string>(undefined); // conversationId của POST /chat, giữ suốt phiên mở trang
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [msgs, busy, open]);

  const pick = async (file?: File) => {
    if (!file) return;
    setImageError("");
    try {
      setImage(await shrink(file));
    } catch {
      setImageError("Không đọc được ảnh này. Bạn thử ảnh JPG, PNG hoặc WEBP nhé.");
    }
  };

  // Đổi tài khoản / đăng xuất → xóa khung chat để người sau không thấy đơn của người trước
  const owner = user?.email ?? "";
  const lastOwner = useRef(owner);
  useEffect(() => {
    if (lastOwner.current && lastOwner.current !== owner) {
      setMsgs([GREETING]);
      convId.current = undefined;
    }
    lastOwner.current = owner;
  }, [owner]);

  const send = async (value = input) => {
    const text = value.trim() || (image ? IMAGE_QUESTION : "");
    if (!text || busy) return;
    const history: Msg[] = [...msgs, { role: "user", content: text, image }];
    setInput("");
    setImage(undefined);
    setImageError("");
    setMsgs(history);
    setBusy(true);
    if (!user) await syncSession(); // nếu không, bot coi là khách vãng lai dù đã đăng nhập ở tab khác
    const { conversationId: id, ...reply } = await ask(history, convId.current, guestOrderKeys());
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
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh data URL của khách, không tối ưu được */}
            {m.image && <img src={m.image} alt="Ảnh bạn đã gửi" className="max-h-40 max-w-[70%] self-end rounded-2xl object-cover shadow-hairline" />}
            <div className={cx(bubble, m.role === "user" ? "self-end rounded-2xl rounded-br-sm bg-brand text-white" : botBubble)}>{m.content}</div>
            {m.detail && <DetailCard p={m.detail} onOpen={() => setOpen(false)} />}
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

      {(image || imageError) && (
        <div className="flex shrink-0 items-center gap-2 border-t border-line bg-white px-2.5 pt-2.5 text-[13px]">
          {image ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="Ảnh sắp gửi" className="size-12 rounded-tile object-cover shadow-hairline" />
              <span className="flex-1 text-gray-500">Bấm gửi để tìm mẫu theo ảnh</span>
              <button type="button" onClick={() => setImage(undefined)} aria-label="Bỏ ảnh" className="p-1.5 text-gray-500"><X size={16} /></button>
            </>
          ) : (
            <span role="alert" className="text-brand">{imageError}</span>
          )}
        </div>
      )}

      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex shrink-0 gap-2 border-t border-line bg-white p-2.5">
        <label title="Tìm theo ảnh" className="flex size-[42px] shrink-0 cursor-pointer items-center justify-center rounded-full text-brand shadow-hairline focus-within:shadow-ring-brand">
          <ImagePlus size={18} />
          <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Gửi ảnh để tìm sản phẩm" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <input value={input} maxLength={1000} onChange={(e) => setInput(e.target.value)} placeholder="Nhập câu hỏi của bạn…" aria-label="Câu hỏi của bạn" className="h-[42px] min-w-0 flex-1 rounded-full px-4 text-sm text-ink-800 shadow-hairline outline-none focus:shadow-ring-brand" />
        <button type="submit" disabled={(!input.trim() && !image) || busy} aria-label="Gửi" className="flex size-[42px] shrink-0 items-center justify-center rounded-full bg-brand text-white disabled:bg-gray-400"><Send size={18} /></button>
      </form>
    </div>
  );
}

"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, Bot, Box, ChevronRight, Flame, GraduationCap, ImagePlus, Maximize2, MessageCircle, Minimize2, Minus, RotateCcw, Scale, Search, Send, Shapes, Sparkles, Tag, Wallet, Wrench, X, type LucideIcon } from "lucide-react";
import type { Product } from "@/lib/data";
import { vnd, cx } from "@/lib/format";
import { ApiError } from "@/lib/api";
import { chat } from "@/lib/remote";
import { useShop } from "@/lib/store";
import { Img } from "./ui";
import { SpecTable, specRows } from "./SpecBox";
import { Lightbox } from "./Lightbox";

type Msg = { role: "user" | "assistant"; content: string; cards?: Product[]; detail?: Product; compare?: Product[]; suggestions?: string[]; image?: string /* data URL */ };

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
/**
 * Thẻ gợi ý ở màn chào. `ask`: gửi ngay; `fill`: điền sẵn vào ô nhập để khách gõ nốt (tên mẫu, ngân sách…).
 * Có thẻ sản phẩm đang hiện thì "Kiểm tra tồn kho" / "Sản phẩm tương tự" không cần tên: bot hiểu "mẫu này".
 */
const STARTERS: { icon: LucideIcon; label: string; ask?: string; fill?: string }[] = [
  { icon: Search, label: "Tìm kiếm sản phẩm", fill: "Tìm mô hình " },
  { icon: Scale, label: "So sánh mô hình", fill: "So sánh " },
  { icon: Wallet, label: "Tư vấn theo ngân sách", fill: "Tư vấn giúp mình mô hình tầm giá " },
  { icon: GraduationCap, label: "Dành cho người mới", ask: "Mình mới chơi mô hình, nên bắt đầu với mẫu nào dễ lắp?" },
  { icon: Sparkles, label: "Sản phẩm mới", ask: "Shop có sản phẩm mới nào về không?" },
  { icon: Flame, label: "Sản phẩm bán chạy", ask: "Sản phẩm nào đang bán chạy nhất?" },
  { icon: Tag, label: "Khuyến mãi", ask: "Đang có flash sale hay mã giảm giá nào không?" },
  { icon: Wrench, label: "Dụng cụ lắp ráp", ask: "Lắp ráp mô hình cần những dụng cụ gì? Shop có bán không?" },
  { icon: Box, label: "Kiểm tra tồn kho", fill: "Kiểm tra còn hàng mẫu " },
  { icon: Shapes, label: "Sản phẩm tương tự", fill: "Tìm mẫu tương tự " },
];

/** Hỏi LBX Bot qua POST /chat; gửi kèm tối đa 12 tin gần nhất (bỏ lời chào). */
type OrderKey = { code: string; key: string };
async function ask(history: Msg[], conversationId?: string, orderKeys?: OrderKey[]): Promise<Msg & { conversationId?: string; orderKeys?: OrderKey[] }> {
  try {
    const image = history.at(-1)?.image; // chỉ gửi ảnh của tin mới nhất
    const { reply, products, detail, compare, suggestions, conversationId: id, orderKeys: keys } = await chat(
      // skus: thẻ sản phẩm đã hiện dưới câu trả lời, để bot hiểu "sản phẩm này" ở câu hỏi tiếp theo
      history.slice(1).slice(-12).map(({ role, content, cards, detail, compare }) => {
        const skus = [...(compare ?? []).map((p) => p.sku), detail?.sku, ...(cards ?? []).map((p) => p.sku)].filter((s): s is string => Boolean(s)).slice(0, 6);
        return skus.length ? { role, content, skus } : { role, content };
      }),
      conversationId,
      image ? { mimeType: "image/jpeg", data: image.slice(image.indexOf(",") + 1) } : undefined,
      orderKeys,
    );
    return { role: "assistant", content: reply, cards: products, detail, compare, suggestions, conversationId: id, orderKeys: keys };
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

/** Bảng so sánh 2–4 sản phẩm (API.md §6.8 compare): giá, tình trạng, hãng, rồi các dòng đặc điểm chung trước. */
function CompareCard({ items, onOpen }: { items: Product[]; onOpen: () => void }) {
  const count = new Map<string, number>();
  for (const p of items) for (const l of new Set(p.specs.map((s) => s.label))) count.set(l, (count.get(l) ?? 0) + 1);
  // Bỏ nhãn trùng với 3 dòng cố định ở trên để không lặp dòng (và key)
  const labels = [...count.entries()].filter(([l]) => !["Giá", "Kho hàng", "Thương hiệu"].includes(l)).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([l]) => l);
  const status = (p: Product) => specRows(p)[2][1];
  const rows: [string, (p: Product) => React.ReactNode][] = [
    ["Giá", (p) => <span className="font-medium text-brand">{vnd(p.price)}</span>],
    ["Kho hàng", (p) => <span className={p.available > 0 || p.isPreorder ? "text-ok" : "text-brand"}>{status(p)}</span>],
    ["Thương hiệu", (p) => p.brand],
    ...labels.map((l): [string, (p: Product) => React.ReactNode] => [l, (p) => p.specs.find((s) => s.label === l)?.value ?? "—"]),
  ];
  return (
    <div className="overflow-x-auto rounded-lg bg-white shadow-hairline">
      <table className="w-full min-w-max border-collapse text-xs leading-4 text-ink-800">
        <thead>
          <tr>
            <th className="sticky left-0 w-[84px] bg-white p-2 text-left align-bottom font-medium text-gray-500">So sánh</th>
            {items.map((p) => (
              <th key={p.sku} className="w-[136px] p-2 text-left align-top font-normal">
                <Link href={`/san-pham/${p.slug}`} onClick={onOpen} className="flex flex-col gap-1.5">
                  <Img className="size-16 rounded-tile" icon={18} src={p.images[0]} alt={p.name} sizes="64px" />
                  <span className="line-clamp-3 font-medium">{p.name}</span>
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, cell], n) => (
            <tr key={label} className={n % 2 ? "bg-white" : "bg-page"}>
              <td className={cx("sticky left-0 p-2 font-medium", n % 2 ? "bg-white" : "bg-page")}>{label}</td>
              {items.map((p) => <td key={p.sku} className="max-w-[160px] p-2 align-top text-gray-700">{cell(p)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ChatBot() {
  const { user, guestOrderKeys, syncSession, rememberOrderKeys } = useShop();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([GREETING]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [image, setImage] = useState<string>();
  const [imageError, setImageError] = useState("");
  const [wide, setWide] = useState(false); // khung chat mở rộng (màn hình lớn)
  const [atBottom, setAtBottom] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const convId = useRef<string>(undefined); // conversationId của POST /chat, giữ suốt phiên mở trang
  const toBottom = (smooth = false) => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  useEffect(() => {
    // Màn chào: đứng ở đầu để thấy lời chào và các thẻ gợi ý; đang trò chuyện: cuộn xuống tin mới nhất
    if (msgs.length === 1 && !busy) listRef.current?.scrollTo({ top: 0 });
    else toBottom();
  }, [msgs, busy, open, wide]);
  const onScroll = () => {
    const el = listRef.current;
    if (el) setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  };
  const fill = (text: string) => {
    setInput(text);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
    });
  };
  const reset = () => {
    setMsgs([GREETING]);
    convId.current = undefined;
    setInput("");
    setImage(undefined);
    setImageError("");
  };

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
    const conv = convId.current;
    const { conversationId: id, orderKeys: keys, ...reply } = await ask(history, conv, guestOrderKeys());
    if (keys?.length) rememberOrderKeys(keys); // khách vừa nhập đúng mã email: lượt sau gửi kèm như đơn đặt trên máy này
    setBusy(false);
    if (convId.current !== conv) return; // khách đã bấm "Cuộc trò chuyện mới" trong lúc chờ
    if (id) convId.current = id;
    setMsgs((m) => [...m, reply]);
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
  const welcome = msgs.length === 1;
  const close = () => setOpen(false);
  const headBtn = "flex size-8 items-center justify-center rounded-full hover:bg-white/15";
  return (
    <div
      role="dialog"
      aria-label="LBX Bot"
      className={cx(
        "fixed bottom-3 right-3 z-[95] flex max-h-[calc(100dvh-24px)] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl bg-page shadow-[0_14px_40px_rgba(0,0,0,0.22)] md:bottom-6 md:right-5",
        wide ? "h-[760px] w-[760px]" : "h-[620px] w-[400px]",
      )}
    >
      <div className="flex h-16 shrink-0 items-center gap-3 bg-brand pl-4 pr-2.5 text-white">
        <span className="flex size-[38px] items-center justify-center rounded-full bg-white text-brand"><Bot size={22} /></span>
        <div className="flex flex-1 flex-col gap-1">
          <span className="text-base font-semibold leading-none">LBX Bot</span>
          <span className="text-xs leading-none text-white/85">Trợ lý AI · trả lời tức thì</span>
        </div>
        {!welcome && <button onClick={reset} aria-label="Cuộc trò chuyện mới" title="Cuộc trò chuyện mới" className={headBtn}><RotateCcw size={17} /></button>}
        <button onClick={() => setWide((w) => !w)} aria-label={wide ? "Thu hẹp khung chat" : "Mở rộng khung chat"} title={wide ? "Thu hẹp" : "Mở rộng"} className={cx(headBtn, "max-md:hidden")}>
          {wide ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>
        <button onClick={close} aria-label="Thu nhỏ khung chat" title="Thu nhỏ" className={headBtn}><Minus size={20} /></button>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={listRef} onScroll={onScroll} aria-live="polite" className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3.5">
          {welcome ? (
            <div className="flex flex-col gap-3">
              <p className="text-[15px] leading-[22px] text-ink-800">Mình là trợ lý AI của LBX HOBBY. Bạn đang tìm kiếm mô hình nào hôm nay?</p>
              <div className={cx("grid gap-2", wide ? "grid-cols-3" : "grid-cols-2")}>
                {STARTERS.map(({ icon: Icon, label, ask: q, fill: f }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => (q ? send(q) : fill(f ?? ""))}
                    className="flex min-h-[78px] flex-col items-start justify-between gap-2.5 rounded-xl bg-white p-3 text-left shadow-hairline transition-shadow hover:shadow-ring-brand"
                  >
                    <Icon size={20} className="text-accent" />
                    <span className="text-[13px] font-medium leading-[18px] text-ink-800">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            msgs.map((m, i) => (
              <div key={i} className="flex flex-col gap-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element -- ảnh data URL của khách, không tối ưu được */}
                {m.image && <img src={m.image} alt="Ảnh bạn đã gửi" className="max-h-40 max-w-[70%] self-end rounded-2xl object-cover shadow-hairline" />}
                <div className={cx(bubble, m.role === "user" ? "self-end rounded-2xl rounded-br-sm bg-brand text-white" : botBubble)}>{m.content}</div>
                {m.compare && m.compare.length > 1 && <CompareCard items={m.compare} onOpen={close} />}
                {m.detail && <DetailCard p={m.detail} onOpen={close} />}
                {m.cards?.map((p) => (
                  <Link key={p.sku} href={`/san-pham/${p.slug}`} onClick={close} className="flex items-center gap-2.5 rounded-lg bg-white p-2 shadow-hairline">
                    <Img className="size-12 shrink-0 rounded-tile" icon={18} src={p.images[0]} alt={p.name} sizes="48px" />
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="line-clamp-2 text-xs font-medium leading-4 text-ink-800">{p.name}</span>
                      <span className="text-[13px] font-medium leading-none text-brand">{vnd(p.price)}</span>
                    </span>
                    <ChevronRight size={16} className="text-gray-400" />
                  </Link>
                ))}
                {/* Câu hỏi gợi ý tiếp theo (API.md §6.8 suggestions): chỉ dưới câu trả lời mới nhất */}
                {i === msgs.length - 1 && !busy && m.suggestions && m.suggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {m.suggestions.map((q) => (
                      <button key={q} type="button" onClick={() => send(q)} className="rounded-2xl bg-white px-3 py-2 text-[13px] leading-none text-brand shadow-ring-brand">{q}</button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
          {busy && <div className={cx(bubble, botBubble, "text-gray-500")}>LBX Bot đang trả lời…</div>}
        </div>
        {!atBottom && (
          <button type="button" onClick={() => toBottom(true)} aria-label="Cuộn xuống tin mới nhất" className="absolute bottom-2 left-1/2 flex size-9 -translate-x-1/2 items-center justify-center rounded-full bg-white text-ink-800 shadow-float">
            <ArrowDown size={18} />
          </button>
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

      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="shrink-0 bg-page p-2.5 pt-1.5">
        <div className="flex items-center gap-1 rounded-xl bg-white py-1 pl-1 pr-1 shadow-hairline focus-within:shadow-ring-brand">
          <label title="Tìm theo ảnh" className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-500 hover:text-brand">
            <ImagePlus size={18} />
            <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Gửi ảnh để tìm sản phẩm" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <input ref={inputRef} value={input} maxLength={1000} onChange={(e) => setInput(e.target.value)} placeholder="Bạn muốn tìm mô hình gì?" aria-label="Câu hỏi của bạn" className="h-10 min-w-0 flex-1 bg-transparent px-1 text-sm text-ink-800 outline-none" />
          <button type="submit" disabled={(!input.trim() && !image) || busy} aria-label="Gửi" className="flex size-9 shrink-0 items-center justify-center rounded-full text-accent disabled:text-gray-350"><Send size={18} /></button>
        </div>
      </form>
    </div>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Star, X, ZoomIn, ZoomOut } from "lucide-react";
import type { Product, Review } from "@/lib/data";
import { cx } from "@/lib/format";
import { ApiError } from "@/lib/api";
import { addReview, productReviews } from "@/lib/remote";
import type { ReviewSummary } from "@/lib/mappers";
import { useShop } from "@/lib/store";
import { Img, Stars, inputCls, optimizable, pill } from "@/components/ui";

const FEATURES = [
  "Mô hình chưa được lắp ráp; bạn cần lắp theo sách hướng dẫn",
  "Sản phẩm gồm nhiều part, cần có dụng cụ để tách",
  "Chiều cao khi hoàn thành 15cm",
  "Là mô hình Action: có khả năng thay đổi nhiều tư thế; trưng bày hoặc pose dáng chụp ảnh",
  "Mô hình được lắp theo kiểu bấm khớp; không phải dùng keo dán",
  "Hộp sản phẩm đi kèm decal nước để trang trí thêm chi tiết",
];

function Specs({ p }: { p: Product }) {
  const rows = [
    ["Thương hiệu", p.brand],
    ["Mã sản phẩm", p.sku],
    ["Tình trạng", p.name.toUpperCase().includes("ORDER") ? "Hàng order (10 - 15 ngày)" : "Có sẵn"],
    ["Chất liệu", "ABS, PVC, Die-cast"],
    ["Chiều cao", "Khoảng 180mm"],
    ["Phụ kiện", "Vũ khí, tay thay thế, đế trưng bày"],
  ];
  return (
    <div className="overflow-hidden rounded-tile shadow-hairline">
      {rows.map(([k, v], n) => (
        <div key={k} className={cx("flex", n % 2 ? "bg-white" : "bg-page")}>
          <span className="w-[140px] shrink-0 px-4 py-3.5 font-medium md:w-[200px]">{k}</span>
          <span className="flex-1 px-4 py-3.5 text-gray-700">{v}</span>
        </div>
      ))}
    </div>
  );
}

/** Đánh giá: server trả đánh giá đã duyệt (+ đánh giá chờ duyệt của chính khách khi đăng nhập) và tóm tắt sao (API.md §6.3). */
function Reviews({ p }: { p: Product }) {
  const { user } = useShop();
  const [shown, setShown] = useState<Review[]>([]);
  const [summary, setSummary] = useState<ReviewSummary>({ avg: 0, count: 0, byStar: {} });
  const [loadErr, setLoadErr] = useState("");
  const [open, setOpen] = useState(false);
  const [star, setStar] = useState(0);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    productReviews(p.slug).then(
      (r) => {
        if (!alive) return;
        setShown(r.items);
        setSummary(r.summary);
        setLoadErr("");
      },
      () => alive && setLoadErr("Không tải được đánh giá, vui lòng thử lại sau."),
    );
    return () => {
      alive = false;
    };
  }, [p.slug, user?.id]);
  const avg = summary.avg;
  const count = summary.count;
  const submit = async () => {
    if (!star) return setErr("Vui lòng chọn số sao.");
    if (text.trim().length < 10) return setErr("Nội dung đánh giá tối thiểu 10 kí tự.");
    if (!user && !name.trim()) return setErr("Vui lòng nhập tên của bạn.");
    setBusy(true);
    try {
      const r = await addReview(p.slug, { star, text: text.trim(), name: user ? undefined : name.trim() });
      setShown((l) => [r, ...l]); // hiện kèm nhãn "Chờ duyệt" cho người vừa viết
      setOpen(false); setStar(0); setText(""); setErr(""); setSent(true);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Không gửi được đánh giá, vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-[18px] border-t border-line pt-6">
      <div className="flex items-center justify-center gap-6">
        <div className="flex flex-col items-center gap-1.5">
          <span className="text-[34px] font-medium leading-none">{avg ? avg.toFixed(1) : 0}/5</span>
          <Stars n={avg} />
          <span className="text-[13px] text-gray-500">{count} đánh giá</span>
        </div>
        <div className="h-20 w-px bg-line" />
        {count ? (
          <div className="flex flex-col gap-1">
            {[5, 4, 3, 2, 1].map((n) => {
              const c = summary.byStar[n] ?? 0;
              return (
                <div key={n} className="flex items-center gap-1.5 text-xs text-gray-500">
                  <span className="w-[22px]">{n}★</span>
                  <div className="h-1.5 w-[110px] rounded bg-page"><div className="h-1.5 rounded bg-hobby" style={{ width: `${(c / count) * 100}%` }} /></div>
                  <span>{c}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <span className="max-w-[220px] text-[15px] text-gray-700">Chưa có đánh giá nào cho sản phẩm này.</span>
        )}
      </div>
      {loadErr && <span className="text-center text-sm text-brand">{loadErr}</span>}
      {sent && <span className="text-center text-sm text-ok">Cảm ơn bạn! Đánh giá sẽ hiển thị sau khi được duyệt.</span>}
      {!open ? (
        <button onClick={() => { setOpen(true); setSent(false); }} className={cx(pill("primary"), "self-center")}>Viết đánh giá</button>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex justify-center gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} onClick={() => { setStar(n); setErr(""); }} aria-label={`${n} sao`}>
                <Star size={26} className={n <= star ? "fill-hobby text-hobby" : "text-gray-400"} />
              </button>
            ))}
          </div>
          {!user && <input value={name} onChange={(e) => { setName(e.target.value); setErr(""); }} placeholder="Tên của bạn" className={inputCls} />}
          <textarea value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} rows={4} placeholder="Chia sẻ cảm nhận của bạn về sản phẩm..." className="rounded-card p-3.5 text-sm leading-6 outline-none shadow-hairline" />
          {err && <span className="text-center text-[13px] text-brand">{err}</span>}
          <div className="flex justify-center gap-2.5">
            <button onClick={() => setOpen(false)} className="rounded-full px-[22px] py-3 text-[15px] shadow-hairline">Hủy</button>
            <button onClick={submit} disabled={busy} className="rounded-full bg-brand px-6 py-3 text-[15px] font-medium text-white disabled:opacity-60">{busy ? "Đang gửi…" : "Gửi đánh giá"}</button>
          </div>
        </div>
      )}
      {shown.map((r) => (
        <div key={r.id} className="flex flex-col gap-1.5 border-t border-line py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-full bg-page text-[13px] font-semibold">{r.user[0].toUpperCase()}</span>
            <span className="text-sm font-semibold text-ink-900">{r.user}</span>
            <Stars n={r.star} size={13} />
            {r.status === "Chờ duyệt" && <span className="rounded-full bg-[rgb(255,243,224)] px-2 py-px text-xs font-medium text-[rgb(180,100,0)]">Chờ duyệt</span>}
          </div>
          <span className="text-sm leading-6">{r.text}</span>
          <span className="text-xs text-gray-500">{r.t}</span>
          {r.reply && (
            <div className="ml-4 rounded-card bg-page px-3 py-2 text-[13px]">
              <b className="font-semibold text-brand">LBX HOBBY phản hồi:</b> {r.reply}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

/** Xem ảnh toàn màn hình: phóng to/thu nhỏ (nút, lăn chuột, nhấp đúp), kéo để di chuyển, ←/→ đổi ảnh, Esc đóng. */
function Lightbox({ pics, start, name, onClose }: { pics: string[]; start: number; name: string; onClose: () => void }) {
  const [i, setI] = useState(start);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const n = pics.length;

  const setZ = (z: number) => {
    const v = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
    setZoom(v);
    if (v === MIN_ZOOM) setPos({ x: 0, y: 0 });
  };
  const go = (d: number) => {
    setI((c) => (c + d + n) % n);
    setZoom(1);
    setPos({ x: 0, y: 0 });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && n > 1) go(-1);
      else if (e.key === "ArrowRight" && n > 1) go(1);
      else if (e.key === "+" || e.key === "=") setZ(zoom + 0.5);
      else if (e.key === "-") setZ(zoom - 0.5);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  });

  const btn = "flex size-10 items-center justify-center rounded-full bg-white/90 text-ink-900 shadow-hairline hover:bg-white disabled:opacity-40";
  return (
    <div role="dialog" aria-modal="true" aria-label={`Xem ảnh ${name}`} className="fixed inset-0 z-[100] flex flex-col bg-black/90" onClick={onClose}>
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-white" onClick={(e) => e.stopPropagation()}>
        <span className="text-sm">{i + 1} / {n} · {Math.round(zoom * 100)}%</span>
        <div className="flex items-center gap-2">
          <button className={btn} onClick={() => setZ(zoom - 0.5)} disabled={zoom <= MIN_ZOOM} aria-label="Thu nhỏ"><ZoomOut size={18} /></button>
          <button className={btn} onClick={() => setZ(zoom + 0.5)} disabled={zoom >= MAX_ZOOM} aria-label="Phóng to"><ZoomIn size={18} /></button>
          <button className={btn} onClick={onClose} aria-label="Đóng"><X size={18} /></button>
        </div>
      </div>
      <div
        className={cx("relative flex-1 touch-none overflow-hidden", zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in")}
        onWheel={(e) => setZ(zoom + (e.deltaY < 0 ? 0.25 : -0.25))}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (zoom > 1) {
            drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) setPos({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y });
        }}
        onPointerUp={() => (drag.current = null)}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={() => setZ(zoom > 1 ? 1 : 2)}
      >
        <div className="absolute inset-0 transition-transform duration-150 ease-out" style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${zoom})`, transitionDuration: drag.current ? "0ms" : undefined }}>
          <Image src={pics[i]} alt={`${name} – ảnh ${i + 1}`} fill sizes="100vw" unoptimized={!optimizable(pics[i])} draggable={false} className="select-none object-contain" />
        </div>
        {n > 1 && (
          <>
            <button className={cx(btn, "absolute left-3 top-1/2 -translate-y-1/2")} onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label="Ảnh trước"><ChevronLeft size={20} /></button>
            <button className={cx(btn, "absolute right-3 top-1/2 -translate-y-1/2")} onClick={(e) => { e.stopPropagation(); go(1); }} aria-label="Ảnh sau"><ChevronRight size={20} /></button>
          </>
        )}
      </div>
    </div>
  );
}

/** Cột ảnh 470px + tab "Đặc điểm nổi bật / Đánh giá sản phẩm" (Product.jsx → Gallery). */
export function Gallery({ p }: { p: Product }) {
  const [i, setI] = useState(0);
  const [tab, setTab] = useState(0);
  const [more, setMore] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const pics = p.images;
  const n = pics.length || 5; // chưa có ảnh: giữ 5 ô placeholder như thiết kế
  const arrow = "absolute top-1/2 flex size-[38px] -translate-y-1/2 items-center justify-center rounded-full bg-white/75 text-gray-400 shadow-hairline";
  return (
    <div className="flex w-full shrink-0 flex-col gap-[26px] border-line bg-white px-4 pb-10 pt-6 tab:w-[470px] tab:border-r">
      <div className="relative px-[34px]">
        <button type="button" onClick={() => pics[i] && setZoomOpen(true)} disabled={!pics[i]} aria-label="Phóng to ảnh" className={cx("group relative block w-full", pics[i] && "cursor-zoom-in")}>
          <Img className="aspect-square w-full tab:aspect-auto tab:h-[440px]" icon={40} src={pics[i]} alt={`${p.name} – ảnh ${i + 1}`} sizes="(max-width: 1100px) 100vw, 400px" priority />
          {pics[i] && <span className="absolute bottom-2 right-2 flex size-9 items-center justify-center rounded-full bg-white/80 text-gray-700 shadow-hairline"><ZoomIn size={18} /></span>}
        </button>
        {zoomOpen && pics.length > 0 && <Lightbox pics={pics} start={i} name={p.name} onClose={() => setZoomOpen(false)} />}
        {n > 1 && <button className={`${arrow} left-0`} onClick={() => setI((i + n - 1) % n)} aria-label="Ảnh trước"><ChevronLeft size={16} /></button>}
        {n > 1 && <button className={`${arrow} right-0`} onClick={() => setI((i + 1) % n)} aria-label="Ảnh sau"><ChevronRight size={16} /></button>}
      </div>
      <div className="flex gap-2.5">
        {Array.from({ length: Math.min(n, 5) }, (_, k) => (
          <button key={k} onClick={() => setI(k)} aria-label={`Xem ảnh ${k + 1}`} className={cx("flex-1 rounded-sm", k === i && "shadow-[inset_0_0_0_2px_var(--color-accent)]")}>
            <Img className={cx("h-[64px] w-full md:h-[78px]", k === i && "bg-transparent")} icon={24} src={pics[k]} sizes="90px" />
          </button>
        ))}
      </div>
      <div className="flex items-center justify-center gap-4">
        <span className="text-[15px]">Chia sẻ</span>
        {[["f", "bg-fb"], ["P", "bg-[rgb(230,0,35)]"], ["X", "bg-ink-900"]].map(([g, c]) => (
          <span key={g} className={`flex size-[22px] items-center justify-center rounded-tile text-[11px] font-bold text-white ${c}`}>{g}</span>
        ))}
      </div>
      <div className="flex justify-center gap-10 md:gap-[60px]">
        {["Đặc điểm nổi bật", "Đánh giá sản phẩm"].map((t, n) => (
          <button key={t} onClick={() => setTab(n)} className="flex flex-col gap-2.5">
            <span className={cx("text-base font-medium leading-none", tab === n ? "text-accent" : "text-ink-800")}>{t}</span>
            <span className={cx("h-0.5", tab === n ? "bg-accent" : "bg-transparent")} />
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <>
          <div className={cx("relative overflow-hidden border-t border-line pt-[30px] text-[15px] leading-[22px]", !more && "max-h-[200px]")}>
            <div>Thông tin sản phẩm:</div>
            {FEATURES.map((t) => <div key={t}>+ {t}</div>)}
            {more && <div className="mt-5"><Specs p={p} /></div>}
            {!more && <div className="absolute inset-x-0 bottom-0 h-[60px] bg-linear-to-b from-white/0 to-white" />}
          </div>
          <button onClick={() => setMore(!more)} className={cx(pill("secondary"), "h-auto self-center py-3")}>
            {more ? "Thu gọn" : "Xem thêm"} {more ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </>
      ) : (
        <Reviews p={p} />
      )}
    </div>
  );
}

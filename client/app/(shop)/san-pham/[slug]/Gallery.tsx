"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BadgeCheck, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Star, ZoomIn } from "lucide-react";
import type { Product, Review } from "@/lib/data";
import { cx } from "@/lib/format";
import { ApiError } from "@/lib/api";
import { addReview, productReviews, reviewEligibility, type ReviewEligibility } from "@/lib/remote";
import type { ReviewSummary } from "@/lib/mappers";
import { useShop } from "@/lib/store";
import { Img, Stars, pill } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { SpecTable } from "@/components/SpecBox";

/** Đánh giá: server trả đánh giá đang hiển thị và tóm tắt sao (API.md §6.3). */
function Reviews({ p }: { p: Product }) {
  const { user } = useShop();
  const [shown, setShown] = useState<Review[]>([]);
  const [summary, setSummary] = useState<ReviewSummary>({ avg: 0, count: 0, byStar: {} });
  const [loadErr, setLoadErr] = useState("");
  const [open, setOpen] = useState(false);
  const [star, setStar] = useState(0);
  const [text, setText] = useState("");
  const [can, setCan] = useState<ReviewEligibility | null>(null);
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
    // Chỉ khách đã mua + nhận hàng mới được viết (API.md §8.25)
    if (user) reviewEligibility(p.slug).then((r) => alive && setCan(r), () => alive && setCan(null));
    else setCan({ canReview: false, reason: "LOGIN" });
    return () => {
      alive = false;
    };
  }, [p.slug, user?.id]);
  const avg = summary.avg;
  const count = summary.count;
  const submit = async () => {
    if (!star) return setErr("Vui lòng chọn số sao.");
    if (text.trim().length < 10) return setErr("Nội dung đánh giá tối thiểu 10 kí tự.");
    setBusy(true);
    try {
      const r = await addReview(p.slug, { star, text: text.trim() });
      setCan({ canReview: false, reason: "ALREADY_REVIEWED" });
      setShown((l) => [r, ...l]);
      setSummary((s) => {
        const count = s.count + 1;
        return { avg: Math.round(((s.avg * s.count + r.star) / count) * 10) / 10, count, byStar: { ...s.byStar, [r.star]: (s.byStar[r.star] ?? 0) + 1 } };
      });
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
      {sent && <span className="text-center text-sm text-ok">Cảm ơn bạn đã đánh giá sản phẩm!</span>}
      {!can?.canReview ? (
        can && !sent && (
          <p className="text-center text-[13px] text-gray-500">
            {can.reason === "LOGIN" ? (
              <><Link href="/dang-nhap" className="text-accent">Đăng nhập</Link> để đánh giá. Chỉ khách đã mua và nhận sản phẩm mới viết được đánh giá.</>
            ) : can.reason === "ALREADY_REVIEWED" ? (
              "Bạn đã đánh giá sản phẩm này."
            ) : (
              "Chỉ khách đã mua và nhận sản phẩm này mới viết được đánh giá."
            )}
          </p>
        )
      ) : !open ? (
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
            {r.verified && <span className="inline-flex items-center gap-1 text-xs text-ok"><BadgeCheck size={14} /> Đã mua hàng</span>}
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
        // Khung đặc điểm do admin nhập (features + specs); chưa có ý nào thì hiện thẳng bảng, không cần "Xem thêm"
        p.features.length ? (
          <>
            <div className={cx("relative overflow-hidden border-t border-line pt-[30px] text-[15px] leading-[22px]", !more && "max-h-[200px]")}>
              <div>Thông tin sản phẩm:</div>
              {p.features.map((t, k) => <div key={k}>+ {t}</div>)}
              {more && <div className="mt-5"><SpecTable p={p} /></div>}
              {!more && <div className="absolute inset-x-0 bottom-0 h-[60px] bg-linear-to-b from-white/0 to-white" />}
            </div>
            <button onClick={() => setMore(!more)} className={cx(pill("secondary"), "h-auto self-center py-3")}>
              {more ? "Thu gọn" : "Xem thêm"} {more ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </>
        ) : (
          <div className="border-t border-line pt-[30px] text-[15px] leading-[22px]"><SpecTable p={p} /></div>
        )
      ) : (
        <Reviews p={p} />
      )}
    </div>
  );
}

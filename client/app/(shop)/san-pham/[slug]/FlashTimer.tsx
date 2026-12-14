"use client";
import { useEffect, useRef, useState } from "react";

const two = (n: number) => String(n).padStart(2, "0");

/** Dải đỏ của flash sale: thanh thời gian đã trôi qua + đồng hồ giờ : phút : giây. */
export function FlashTimer({ startsAt, endsAt, onEnd }: { startsAt: string; endsAt: string; onEnd: () => void }) {
  // Chỉ đọc giờ sau khi mount để HTML dựng sẵn và trình duyệt không lệch nhau
  const [now, setNow] = useState<number | null>(null);
  const end = new Date(endsAt).getTime();
  const done = useRef(onEnd);
  done.current = onEnd;
  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      if (Date.now() >= end) done.current();
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [end]);
  const left = now === null ? null : Math.max(0, Math.ceil((end - now) / 1000));
  const start = new Date(startsAt).getTime();
  const passed = now === null || end <= start ? 0 : Math.min(100, Math.max(3, ((now - start) / (end - start)) * 100));
  const parts = left === null ? ["--", "--", "--"] : [two(Math.floor(left / 3600)), two(Math.floor((left % 3600) / 60)), two(left % 60)];
  return (
    <div className="flex items-center justify-between gap-4 bg-brand px-4 py-2.5">
      <div className="flex min-w-0 max-w-[260px] flex-1 flex-col gap-1.5">
        <span className="text-[13px] font-semibold uppercase leading-none text-white">Flash sale</span>
        <div className="h-[5px] overflow-hidden rounded-full bg-white/80">
          <div className="h-full rounded-full bg-hobby" style={{ width: `${passed}%` }} />
        </div>
      </div>
      <div role="timer" aria-label="Thời gian còn lại" className="flex items-center gap-2 text-lg font-bold text-white">
        {parts.map((v, i) => (
          <span key={i} className="flex items-center gap-2">
            {i > 0 && ":"}
            <span className="min-w-10 rounded-tile bg-white px-2 py-1.5 text-center leading-none text-ink-900">{v}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import { cx } from "@/lib/format";
import { optimizable } from "./ui";

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

/** Xem ảnh toàn màn hình: phóng to/thu nhỏ (nút, lăn chuột, nhấp đúp), kéo để di chuyển, ←/→ đổi ảnh, Esc đóng. */
export function Lightbox({ pics, start, name, onClose }: { pics: string[]; start: number; name: string; onClose: () => void }) {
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
  return createPortal(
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
    </div>,
    document.body,
  );
}

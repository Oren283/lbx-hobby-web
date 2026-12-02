"use client";
/** Primitives admin — dựng lại từ ui_kits/admin/AdminShared.jsx (Badge, Btn, Card, Field, Search, PageHead, Tabs, Table, Modal, Thumb). */
import Link from "next/link";
import { useEffect } from "react";
import { Check, ChevronLeft, ImageIcon, Search as SearchIcon, X, type LucideIcon } from "lucide-react";
import { TONE } from "@/lib/data";
import { cx } from "@/lib/format";

const TONE_CLS = {
  ok: "bg-t-ok/15 text-t-ok",
  warn: "bg-t-warn/15 text-t-warn",
  bad: "bg-t-bad/13 text-t-bad",
  info: "bg-t-info/13 text-t-info",
  muted: "bg-t-muted/15 text-t-muted",
};

export function Badge({ children, tone }: { children: React.ReactNode; tone?: keyof typeof TONE_CLS }) {
  const t = tone ?? (typeof children === "string" ? TONE[children] : undefined) ?? "muted";
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] text-[13px] font-medium leading-[18px]", TONE_CLS[t])}>
      <span className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

type BtnProps = {
  kind?: "primary" | "ghost" | "quiet" | "danger";
  icon?: LucideIcon;
  children?: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  type?: "button" | "submit";
  title?: string;
  href?: string;
};
export function Btn({ kind = "ghost", icon: I, children, onClick, disabled, className, type = "button", title, href }: BtnProps) {
  const cls = cx(
    "inline-flex h-[38px] items-center justify-center gap-2 whitespace-nowrap rounded-md border text-sm font-medium leading-none transition-[filter] hover:brightness-95 disabled:opacity-45 disabled:hover:brightness-100",
    children ? "px-3.5" : "px-2.5",
    kind === "primary" && "border-brand bg-brand text-white",
    kind === "ghost" && "border-a-line bg-a-surface text-a-ink",
    kind === "quiet" && "border-transparent bg-transparent text-a-ink hover:bg-a-hover hover:brightness-100",
    kind === "danger" && "border-a-line bg-a-surface text-t-bad",
    className,
  );
  const inner = (
    <>
      {I && <I size={16} />}
      {children}
    </>
  );
  if (href) return <Link href={href} className={cls} title={title}>{inner}</Link>;
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={cls} title={title} aria-label={!children ? title : undefined}>
      {inner}
    </button>
  );
}

export function Card({ children, title, right, className, pad = "p-5" }: { children?: React.ReactNode; title?: React.ReactNode; right?: React.ReactNode; className?: string; pad?: string }) {
  return (
    <div className={cx("flex min-w-0 flex-col gap-3.5 rounded-lg border border-a-line bg-a-surface", pad, className)}>
      {title && (
        <div className="flex items-center gap-3">
          <span className="text-base font-semibold">{title}</span>
          {right && <div className="ml-auto">{right}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

export const inputCls =
  "h-[38px] w-full min-w-0 rounded-md border border-a-line bg-a-sunk px-3 text-sm text-a-ink outline-none focus:border-a-link disabled:opacity-60";

export function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cx("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="text-[13px] font-medium text-a-muted">{label}</span>
      {children}
    </label>
  );
}

export function Search({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative max-w-[360px] flex-[1_1_220px]">
      <SearchIcon size={16} className="absolute left-3 top-[11px] text-a-muted" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cx(inputCls, "pl-9")} />
    </div>
  );
}

export function PageHead({ title, sub, right, back }: { title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode; back?: [string, string] }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        {back && (
          <Link href={back[1]} className="flex items-center gap-1 text-sm text-a-link">
            <ChevronLeft size={16} /> {back[0]}
          </Link>
        )}
        <h1 className="text-[22px] font-semibold leading-tight md:text-[26px]">{title}</h1>
        {sub && <span className="text-sm text-a-muted">{sub}</span>}
      </div>
      {right && <div className="ml-auto flex flex-wrap gap-2">{right}</div>}
    </div>
  );
}

export function Tabs<K extends string>({ items, value, onChange }: { items: [K, string, number?][]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-a-line">
      {items.map(([k, l, n]) => (
        <button
          key={k}
          onClick={() => onChange(k)}
          className={cx("-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm", value === k ? "border-brand font-semibold text-a-ink" : "border-transparent text-a-muted")}
        >
          {l}
          {n != null && <span className="rounded-[10px] bg-a-hover px-[7px] text-xs font-medium text-a-muted">{n}</span>}
        </button>
      ))}
    </div>
  );
}

export type Col<T> = { h: React.ReactNode; w?: string; align?: "left" | "right" | "center"; r: (row: T) => React.ReactNode };
export function Table<T>({ cols, rows, onRow, minWidth = 720, empty = "Không có dữ liệu." }: { cols: Col<T>[]; rows: T[]; onRow?: (r: T) => void; minWidth?: number; empty?: string }) {
  const grid = cols.map((c) => c.w ?? "minmax(160px,1fr)").join(" ");
  const al = (a?: string) => (a === "right" ? "text-right justify-self-end" : a === "center" ? "text-center justify-self-center" : "");
  return (
    <div className="-mx-5 overflow-x-auto">
      <div className="px-5" style={{ minWidth }}>
        <div className="grid gap-3 border-b border-a-line pb-2.5" style={{ gridTemplateColumns: grid }}>
          {cols.map((c, i) => (
            <span key={i} className={cx("text-xs font-medium uppercase tracking-[0.04em] text-a-muted", al(c.align))}>{c.h}</span>
          ))}
        </div>
        {rows.length === 0 && <div className="py-8 text-center text-sm text-a-muted">{empty}</div>}
        {rows.map((r, j) => (
          <div
            key={j}
            onClick={onRow ? () => onRow(r) : undefined}
            className={cx("grid items-center gap-3 border-b border-a-line py-3 text-sm", onRow && "cursor-pointer hover:bg-a-hover")}
            style={{ gridTemplateColumns: grid }}
          >
            {cols.map((c, i) => (
              <div key={i} className={cx("min-w-0", al(c.align))}>{c.r(r)}</div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Modal({ open, title, onClose, children, footer, width = 560 }: { open: boolean; title: React.ReactNode; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; width?: number }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div onClick={onClose} className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/45 px-3 py-[6vh]">
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal className="flex w-full flex-col rounded-[10px] border border-a-line bg-a-surface" style={{ maxWidth: width }}>
        <div className="flex items-center border-b border-a-line px-5 py-4">
          <span className="text-[17px] font-semibold">{title}</span>
          <Btn kind="quiet" icon={X} onClick={onClose} className="ml-auto" title="Đóng" />
        </div>
        <div className="flex flex-col gap-3.5 p-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-a-line px-5 py-3.5">{footer}</div>}
      </div>
    </div>
  );
}

/** Ảnh vuông; không có `src` thì hiện ô xám + biểu tượng như trước. */
export function Thumb({ s = 44, src, alt = "" }: { s?: number; src?: string; alt?: string }) {
  return (
    <div className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-a-hover" style={{ width: s, height: s }}>
      <ImageIcon size={s * 0.4} className="text-a-muted" />
      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh quản trị, không cần tối ưu */}
      {src && <img src={src} alt={alt} loading="lazy" className="absolute inset-0 size-full object-cover" />}
    </div>
  );
}

export function CheckBox({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <span
      role="checkbox"
      aria-checked={on}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={cx("inline-flex size-[18px] cursor-pointer items-center justify-center rounded border-[1.5px]", on ? "border-brand bg-brand" : "border-a-line")}
    >
      {on && <Check size={12} className="text-white" />}
    </span>
  );
}

export function Stat({ label, value, sub, href }: { label: string; value: React.ReactNode; sub?: string; href?: string }) {
  const body = (
    <Card pad="p-[18px]" className="h-full gap-1.5">
      <span className="text-[13px] font-medium text-a-muted">{label}</span>
      <span className="text-[24px] font-semibold leading-tight md:text-[26px]">{value}</span>
      {sub && <span className="text-[13px] text-a-muted">{sub}</span>}
    </Card>
  );
  return href ? <Link href={href} className="block hover:brightness-[0.98]">{body}</Link> : body;
}

/** Xuất CSV (mở được bằng Excel, có BOM UTF-8 để giữ tiếng Việt) */
export function downloadCSV(name: string, head: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "﻿" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = name + ".csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

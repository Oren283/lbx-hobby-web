"use client";
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Banknote, Box, Clock, Star, User, type LucideIcon } from "lucide-react";
import type { AssistantBlock, BlockTone } from "@/lib/remote";
import { cx } from "@/lib/format";

// Khối giao diện dưới câu trả lời của Trợ lý AI (API.md §7.16 `blocks`). Dữ liệu do server dựng từ kết quả công cụ;
// mọi chữ render qua React (escape), không dùng HTML thô. Màu lấy từ biến giao diện admin (sáng / tối).

const TONE_TEXT: Record<BlockTone, string> = { good: "text-t-ok", warn: "text-t-warn", bad: "text-t-bad", info: "text-t-info", muted: "text-a-muted" };
const SERIES: Record<"blue" | "green" | "red" | "orange", string> = { blue: "bg-a-link", green: "bg-t-ok", red: "bg-brand", orange: "bg-t-warn" };
const SERIES_VAR: string[] = ["var(--a-link)", "var(--t-ok)", "var(--t-warn)", "var(--t-info)", "var(--t-bad)", "var(--t-muted)"];
const ICONS: Record<string, LucideIcon> = { clock: Clock, box: Box, star: Star, money: Banknote, alert: AlertTriangle, user: User };
const money = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;
/** Nhãn trục: 125.500.000 → "125,5 triệu". */
const short = (n: number) => (n >= 1e9 ? `${+(n / 1e9).toFixed(1)} tỷ` : n >= 1e6 ? `${+(n / 1e6).toFixed(1)} triệu` : n >= 1e3 ? `${+(n / 1e3).toFixed(0)}k` : String(Math.round(n)));
const card = "rounded-xl border border-a-line bg-a-surface";
const Title = ({ children }: { children?: React.ReactNode }) => (children ? <div className="text-[13px] font-semibold text-a-ink">{children}</div> : null);

function Stats({ b }: { b: Extract<AssistantBlock, { type: "stats" }> }) {
  return (
    <div className="flex flex-col gap-2">
      <Title>{b.title}</Title>
      <div className="grid grid-cols-2 gap-2">
        {b.items.map((s) => (
          <div key={s.label} className="flex min-w-0 flex-col gap-1 rounded-xl bg-a-sunk p-3">
            <span className="truncate text-xs text-a-muted">{s.label}</span>
            <span className="truncate text-[17px] font-semibold text-a-ink">{s.value}</span>
            {s.note && <span className={cx("text-xs", TONE_TEXT[s.tone ?? "muted"])}>{s.note}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Bars({ b }: { b: Extract<AssistantBlock, { type: "bars" }> }) {
  const max = Math.max(1, ...b.series.flatMap((s) => s.values));
  const ticks = [1, 0.75, 0.5, 0.25].map((f) => max * f);
  const fmt = (v: number) => (b.unit === "vnd" ? short(v) : Math.round(v).toLocaleString("vi-VN"));
  return (
    <div className={cx(card, "flex flex-col gap-2 p-3")}>
      <Title>{b.title}</Title>
      <div className="flex gap-2">
        <div className="flex h-40 flex-col justify-between pb-5 text-right text-[11px] text-a-muted">
          {ticks.map((t) => <span key={t}>{fmt(t)}</span>)}
        </div>
        <div className="relative flex h-40 flex-1 items-end gap-1.5 border-b border-a-line pb-0">
          {b.labels.map((label, i) => (
            <div key={label + i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              <div className="flex h-[calc(100%-20px)] w-full items-end justify-center gap-[3px]">
                {b.series.map((s) => (
                  <div
                    key={s.name}
                    title={`${s.name} ${label}: ${b.unit === "vnd" ? money(s.values[i] ?? 0) : s.values[i]}`}
                    className={cx("w-full max-w-7 rounded-t-[5px] opacity-85", SERIES[s.color])}
                    style={{ height: `${Math.max(0, ((s.values[i] ?? 0) / max) * 100)}%` }}
                  />
                ))}
              </div>
              <span className="mt-1 h-4 truncate text-[10px] text-a-muted">{label}</span>
            </div>
          ))}
        </div>
      </div>
      {b.series.length > 1 && (
        <div className="flex flex-wrap gap-3 text-xs text-a-muted">
          {b.series.map((s) => <span key={s.name} className="flex items-center gap-1.5"><span className={cx("size-2.5 rounded-sm", SERIES[s.color])} />{s.name}</span>)}
        </div>
      )}
    </div>
  );
}

function Ranking({ b }: { b: Extract<AssistantBlock, { type: "ranking" }> }) {
  const max = Math.max(1, ...b.items.map((i) => i.value));
  return (
    <div className="flex flex-col gap-2.5">
      <Title>{b.title}</Title>
      {b.items.map((it, i) => (
        <div key={it.label + i} className="flex items-start gap-2">
          <span className="w-4 pt-0.5 text-sm text-a-muted">{i + 1}</span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="truncate font-medium text-a-ink">{it.label}</span>
              <span className="shrink-0 text-a-ink">{it.value.toLocaleString("vi-VN")}{b.unit ? ` ${b.unit}` : ""}</span>
            </div>
            <div className="h-1 rounded-full bg-a-sunk"><div className="h-1 rounded-full bg-brand" style={{ width: `${(it.value / max) * 100}%` }} /></div>
            {it.sub && <span className="text-xs text-a-muted">{it.sub}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

function Orders({ b }: { b: Extract<AssistantBlock, { type: "orders" }> }) {
  return (
    <div className="flex flex-col gap-2">
      <Title>{b.title}</Title>
      {b.items.map((o) => (
        <Link key={o.code} href={`/don-hang/${encodeURIComponent(o.code.replace(/^#/, ""))}`} className={cx(card, "flex flex-col gap-0.5 p-3 transition-colors hover:border-a-link")}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-semibold text-a-ink">{o.code}</span>
            <span className="font-semibold text-a-ink">{money(o.amount)}</span>
          </div>
          {o.line && <span className="text-[13px] text-a-muted">{o.line}</span>}
          {o.warn && <span className="text-[13px] text-t-warn">{o.warn}</span>}
        </Link>
      ))}
    </div>
  );
}

function TableBlock({ b }: { b: Extract<AssistantBlock, { type: "table" }> }) {
  return (
    <div className="flex flex-col gap-2">
      <Title>{b.title}</Title>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[320px] text-[13px]">
          <thead>
            <tr className="border-b border-a-line">
              {b.columns.map((c) => <th key={c.label} className={cx("py-2 pr-2 font-semibold text-a-ink", c.align === "right" ? "text-right" : "text-left")}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {b.rows.map((row, i) => (
              <tr key={i} className="border-b border-a-line last:border-0">
                {row.map((cell, j) => (
                  <td key={j} className={cx("py-2 pr-2 align-top", b.columns[j]?.align === "right" ? "text-right" : "text-left", cell.tone ? TONE_TEXT[cell.tone] : "text-a-ink")}>{cell.v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {b.note && <p className="text-xs text-a-muted">{b.note}</p>}
    </div>
  );
}

function Donut({ b }: { b: Extract<AssistantBlock, { type: "donut" }> }) {
  const total = b.segments.reduce((s, x) => s + x.value, 0);
  let acc = 0;
  const stops = total
    ? b.segments.map((s, i) => {
        const from = (acc / total) * 100;
        acc += s.value;
        return `${SERIES_VAR[i % SERIES_VAR.length]} ${from}% ${(acc / total) * 100}%`;
      })
    : ["var(--a-line) 0% 100%"];
  return (
    <div className={cx(card, "flex flex-col gap-3 p-3.5")}>
      <Title>{b.title}</Title>
      <div>
        <div className="text-[22px] font-semibold text-a-ink">{b.total}</div>
        <div className="text-xs text-a-muted">{b.caption}</div>
      </div>
      <div className="flex items-center gap-4">
        <div className="relative size-24 shrink-0 rounded-full" style={{ background: `conic-gradient(${stops.join(",")})` }} role="img" aria-label={b.segments.map((s) => `${s.label} ${s.display}`).join(", ")}>
          <div className="absolute inset-[14px] flex flex-col items-center justify-center rounded-full bg-a-surface">
            <span className="text-base font-semibold text-a-ink">{b.center}</span>
            <span className="text-[10px] text-a-muted">{b.centerLabel}</span>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {b.segments.length === 0 && <span className="text-[13px] text-a-muted">Chưa có giao dịch.</span>}
          {b.segments.map((s, i) => (
            <div key={s.label} className="flex items-center justify-between gap-2 text-[13px]">
              <span className="flex items-center gap-2 text-a-ink"><span className="size-2.5 rounded-full" style={{ background: SERIES_VAR[i % SERIES_VAR.length] }} />{s.label}</span>
              <span className="font-semibold text-a-ink">{s.display}</span>
            </div>
          ))}
        </div>
      </div>
      {b.rows.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-a-line pt-3">
          {b.rows.map((r) => (
            <div key={r.label} className="flex justify-between gap-2 text-[13px]">
              <span className="text-a-ink">{r.label}</span>
              <span className={cx("font-semibold", r.tone ? TONE_TEXT[r.tone] : "text-a-ink")}>{r.value}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Tasks({ b }: { b: Extract<AssistantBlock, { type: "tasks" }> }) {
  return (
    <div className="flex flex-col gap-2">
      <Title>{b.title}</Title>
      {b.items.map((t) => {
        const Icon = ICONS[t.icon] ?? AlertTriangle;
        const body = <><Icon size={16} className="mt-0.5 shrink-0 text-brand" /><span>{t.text}</span></>;
        // Chỉ link nội bộ admin (server chỉ gửi đường dẫn bắt đầu bằng "/")
        return t.href?.startsWith("/") && !t.href.startsWith("//") ? (
          <Link key={t.text} href={t.href} className="flex gap-2 text-sm text-a-ink hover:text-a-link">{body}</Link>
        ) : (
          <div key={t.text} className="flex gap-2 text-sm text-a-ink">{body}</div>
        );
      })}
    </div>
  );
}

function Calculator({ b }: { b: Extract<AssistantBlock, { type: "calculator" }> }) {
  const [price, setPrice] = useState(String(b.price));
  const [cost, setCost] = useState(String(b.cost));
  const [pct, setPct] = useState(Math.min(50, Math.max(0, b.discountPct)));
  const p = Math.max(0, +price || 0);
  const c = Math.max(0, +cost || 0);
  const after = Math.round(p * (1 - pct / 100));
  const before = p - c;
  const now = after - c;
  const input = "h-10 w-full rounded-full border border-a-line bg-a-surface px-4 text-sm text-a-ink outline-none focus:border-a-link";
  return (
    <div className={cx(card, "flex flex-col gap-2.5 p-3.5")}>
      <div>
        <div className="text-sm font-semibold text-a-ink">{b.title ?? "AI phân tích giá bán"}</div>
        <div className="text-xs text-a-muted">Công cụ minh họa tính lợi nhuận gộp trên một sản phẩm</div>
      </div>
      <label className="flex flex-col gap-1 text-xs font-medium text-a-muted">Giá bán hiện tại (VNĐ)<input className={input} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, "").slice(0, 12))} /></label>
      <label className="flex flex-col gap-1 text-xs font-medium text-a-muted">Giá vốn (VNĐ)<input className={input} inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value.replace(/\D/g, "").slice(0, 12))} /></label>
      <label className="flex flex-col gap-1.5 text-xs font-medium text-a-muted">
        <span className="flex justify-between"><span>Mức giảm giá</span><span className="font-semibold text-a-ink">{pct}%</span></span>
        <input type="range" min={0} max={50} step={1} value={pct} onChange={(e) => setPct(+e.target.value)} className="accent-[var(--a-link)]" aria-label="Mức giảm giá" />
        <span className="flex justify-between text-[11px]"><span>0%</span><span>25%</span><span>50%</span></span>
      </label>
      <div className="flex flex-col gap-1.5 border-t border-a-line pt-2.5 text-[13px]">
        <div className="flex justify-between"><span className="text-a-ink">Giá sau giảm</span><span className="font-semibold text-a-ink">{money(after)}</span></div>
        <div className="flex justify-between"><span className="text-a-ink">Lợi nhuận ban đầu</span><span className="font-semibold text-a-ink">{money(before)}</span></div>
        <div className="flex items-baseline justify-between">
          <span className="text-a-ink">Lợi nhuận sau giảm</span>
          <span className={cx("text-lg font-semibold", now > 0 ? "text-t-ok" : "text-t-bad")}>{money(now)}</span>
        </div>
        {after > 0 && <span className="text-right text-xs text-a-muted">Biên lợi nhuận {((now / after) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%{now <= 0 ? " · bán lỗ" : ""}</span>}
      </div>
    </div>
  );
}

export function AssistantBlocks({ blocks }: { blocks: AssistantBlock[] }) {
  if (!blocks.length) return null;
  return (
    <div className="flex w-full flex-col gap-3">
      {blocks.map((b, i) => {
        switch (b.type) {
          case "stats": return <Stats key={i} b={b} />;
          case "bars": return <Bars key={i} b={b} />;
          case "ranking": return <Ranking key={i} b={b} />;
          case "orders": return <Orders key={i} b={b} />;
          case "table": return <TableBlock key={i} b={b} />;
          case "donut": return <Donut key={i} b={b} />;
          case "tasks": return <Tasks key={i} b={b} />;
          case "steps":
            return (
              <div key={i} className="flex flex-col gap-1.5">
                <Title>{b.title}</Title>
                <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-a-ink">{b.items.map((s) => <li key={s}>{s}</li>)}</ol>
              </div>
            );
          case "calculator": return <Calculator key={i} b={b} />;
          case "note": return <p key={i} className="text-sm text-a-ink"><b>{b.label}:</b> {b.text}</p>;
          default: return null; // loại khối lạ (server mới hơn): bỏ qua
        }
      })}
    </div>
  );
}

/** Chữ trả lời: dòng "Đề xuất: …" / "Ưu tiên: …" in đậm nhãn như mẫu. Văn bản thuần, React escape. */
export function ReplyText({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      {text.split(/\n+/).map((line, i) => {
        const m = /^(Đề xuất|Ưu tiên|Lưu ý|Gợi ý):\s*(.*)$/.exec(line.trim());
        return m ? <p key={i}><b>{m[1]}:</b> {m[2]}</p> : <p key={i}>{line}</p>;
      })}
    </div>
  );
}

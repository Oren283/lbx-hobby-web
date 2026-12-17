import { TONE } from "@/lib/data";
import { cx } from "@/lib/format";

const CLS = {
  ok: "bg-[rgb(21,140,85)]/10 text-[rgb(21,140,85)]",
  warn: "bg-[rgb(180,100,0)]/10 text-[rgb(180,100,0)]",
  bad: "bg-brand/10 text-brand",
  info: "bg-accent/10 text-accent",
  muted: "bg-gray-500/10 text-gray-500",
};

export function StatusPill({ s }: { s: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", CLS[TONE[s] ?? "muted"])}>
      <span className="size-1.5 rounded-full bg-current" />
      {s}
    </span>
  );
}

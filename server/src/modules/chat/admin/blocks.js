// Khối giao diện của Trợ lý admin (API.md §7.16 `blocks`): server dựng TỪ DỮ LIỆU công cụ (không từ chữ model),
// kiểm bằng zod trước khi trả, admin render bằng React (escape sẵn). Model không thể chèn HTML / link vào khối.
import { z } from "zod";

const text = (max = 200) => z.string().max(max);
const tone = z.enum(["good", "warn", "bad", "info", "muted"]).optional();
const num = z.number().finite();

const stat = z.object({ label: text(60), value: text(40), note: text(120).optional(), tone });
const blockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stats"), title: text(80).optional(), items: z.array(stat).min(1).max(8) }),
  z.object({
    type: z.literal("bars"),
    title: text(80).optional(),
    unit: z.enum(["vnd", "count"]),
    labels: z.array(text(20)).min(1).max(31),
    series: z.array(z.object({ name: text(40), color: z.enum(["blue", "green", "red", "orange"]), values: z.array(num).max(31) })).min(1).max(3),
  }),
  z.object({ type: z.literal("ranking"), title: text(80).optional(), unit: text(10), items: z.array(z.object({ label: text(120), value: num, sub: text(80).optional() })).min(1).max(10) }),
  z.object({
    type: z.literal("orders"),
    title: text(80).optional(),
    items: z.array(z.object({ code: text(20), amount: num, line: text(120), warn: text(120).optional() })).min(1).max(10),
  }),
  z.object({
    type: z.literal("table"),
    title: text(80).optional(),
    columns: z.array(z.object({ label: text(40), align: z.enum(["left", "right"]).optional() })).min(1).max(6),
    rows: z.array(z.array(z.object({ v: text(200), tone }))).max(30),
    note: text(300).optional(),
  }),
  z.object({
    type: z.literal("donut"),
    title: text(80).optional(),
    total: text(40),
    caption: text(80),
    center: text(20),
    centerLabel: text(30),
    segments: z.array(z.object({ label: text(40), value: num, display: text(40) })).max(6),
    rows: z.array(z.object({ label: text(60), value: text(40), tone })).max(6),
  }),
  z.object({ type: z.literal("tasks"), title: text(80).optional(), items: z.array(z.object({ icon: z.enum(["clock", "box", "star", "money", "alert", "user"]), text: text(160), href: text(80).optional() })).max(8) }),
  z.object({ type: z.literal("steps"), title: text(120), items: z.array(text(400)).max(10) }),
  z.object({ type: z.literal("calculator"), title: text(120).optional(), price: num, cost: num, discountPct: num }),
  z.object({ type: z.literal("note"), label: text(30), text: text(400) }),
]);

export const BLOCK_TYPES = blockSchema.options.map((o) => o.shape.type.value);

/** Giữ các khối hợp lệ (tối đa `max`), bỏ khối sai shape thay vì làm hỏng câu trả lời. */
export function validBlocks(blocks, max = 4) {
  const out = [];
  for (const b of blocks) {
    const r = blockSchema.safeParse(b);
    if (r.success) out.push(r.data);
    else console.error("Trợ lý: bỏ khối giao diện sai shape:", b?.type, r.error.issues[0]?.message);
    if (out.length >= max) break;
  }
  return out;
}

/* ───── Định dạng ───── */
export const money = (n) => `${Math.round(n ?? 0).toLocaleString("vi-VN")}đ`;
export const changeNote = (pct, what = "hôm qua") => (pct === null || pct === undefined ? `Chưa có số liệu ${what}` : `${pct >= 0 ? "↑ +" : "↓ "}${pct.toLocaleString("vi-VN")}% so với ${what}`);
export const changeTone = (pct) => (pct === null || pct === undefined ? "muted" : pct >= 0 ? "good" : "bad");

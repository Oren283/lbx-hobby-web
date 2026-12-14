import type { ReactNode } from "react";
import { slugify } from "@/lib/format";

/** Dựng nội dung bài viết từ ký hiệu đơn giản (API.md §2.7). Không dùng HTML thô. */
type Block =
  | { kind: "h"; level: 2 | 3; text: string; id: string }
  | { kind: "ul"; items: string[] }
  | { kind: "img"; src: string; caption: string }
  | { kind: "hr" }
  | { kind: "p"; lines: string[] };

const safeUrl = (u: string) => /^(https?:\/\/|\/(?!\/))/i.test(u);

function parse(body: string[]): Block[] {
  const out: Block[] = [];
  let headings = 0;
  for (const chunk of body) {
    let last: Block | undefined; // đoạn / danh sách đang gom trong cùng một khối
    for (const raw of chunk.split("\n")) {
      const line = raw.trim();
      const h = /^(##|###)\s+(.+)$/.exec(line);
      const img = /^!\[(.*?)\]\((\S+)\)$/.exec(line);
      const li = /^[-*]\s+(.+)$/.exec(line);
      if (!line) last = undefined;
      else if (h) {
        const text = h[2].replace(/\*\*/g, "");
        out.push({ kind: "h", level: h[1] === "##" ? 2 : 3, text, id: `muc-${++headings}-${slugify(text)}` });
        last = undefined;
      } else if (img && safeUrl(img[2])) {
        out.push({ kind: "img", caption: img[1], src: img[2] });
        last = undefined;
      } else if (line === "---") {
        out.push({ kind: "hr" });
        last = undefined;
      } else if (li) {
        if (last?.kind === "ul") last.items.push(li[1]);
        else out.push((last = { kind: "ul", items: [li[1]] }));
      } else if (last?.kind === "p") last.lines.push(line);
      else out.push((last = { kind: "p", lines: [line] }));
    }
  }
  return out;
}

/** **chữ đậm** và [liên kết](url). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^\s)]+\))/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={i} className="font-semibold text-ink-900">{inline(part.slice(2, -2))}</strong>;
    const a = /^\[([^\]]+)\]\(([^\s)]+)\)$/.exec(part);
    if (a && safeUrl(a[2])) return <a key={i} href={a[2]} target={a[2].startsWith("/") ? undefined : "_blank"} rel="noreferrer" className="text-accent underline">{a[1]}</a>;
    return part;
  });
}

export function ArticleBody({ body }: { body: string[] }) {
  const blocks = parse(body);
  const toc = blocks.filter((b) => b.kind === "h");
  return (
    <>
      {toc.length > 1 && (
        <nav aria-label="Nội dung bài viết" className="flex flex-col gap-2 rounded-card border border-line p-4">
          <span className="text-[15px] font-semibold uppercase">Nội dung bài viết</span>
          <ol className="flex flex-col gap-1.5">
            {toc.map((h, i) => (
              <li key={h.id} className={h.level === 3 ? "pl-5" : ""}>
                <a href={`#${h.id}`} className="text-sm text-accent hover:underline">{i + 1}. {h.text}</a>
              </li>
            ))}
          </ol>
        </nav>
      )}
      {blocks.map((b, i) => {
        if (b.kind === "h")
          return b.level === 2
            ? <h2 key={i} id={b.id} className="scroll-mt-24 pt-2 text-xl font-semibold md:text-[22px]">{b.text}</h2>
            : <h3 key={i} id={b.id} className="scroll-mt-24 text-[17px] font-semibold">{b.text}</h3>;
        if (b.kind === "ul")
          return (
            <ul key={i} className="flex list-disc flex-col gap-1.5 pl-5">
              {b.items.map((t, j) => <li key={j} className="text-[15px] leading-7 text-gray-700">{inline(t)}</li>)}
            </ul>
          );
        if (b.kind === "img")
          return (
            <figure key={i} className="flex flex-col items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- không biết trước kích thước ảnh trong bài */}
              <img src={b.src} alt={b.caption} loading="lazy" className="h-auto max-w-full rounded-card" />
              {b.caption && <figcaption className="text-center text-sm text-gray-500">{b.caption}</figcaption>}
            </figure>
          );
        if (b.kind === "hr") return <hr key={i} className="border-line" />;
        return (
          <p key={i} className="text-[15px] leading-7 text-gray-700">
            {b.lines.map((l, j) => <span key={j}>{j > 0 && <br />}{inline(l)}</span>)}
          </p>
        );
      })}
    </>
  );
}

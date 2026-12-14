"use client";
import { useRef, useState } from "react";
import { Bold, Heading2, Heading3, ImagePlus, Link2, List, Loader2, Minus, type LucideIcon } from "lucide-react";
import { useAdmin } from "@/lib/store";
import { Btn, inputCls } from "./ui";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Ô soạn nội dung bài viết. Văn bản thuần + ký hiệu đơn giản (API.md §2.7), website tự dựng tiêu đề, mục lục, ảnh.
 * Các nút chỉ chèn ký hiệu vào vị trí con trỏ; ảnh được tải lên ngay (POST /admin/uploads) rồi chèn đường dẫn.
 */
export function PostEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { uploadImage } = useAdmin();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  /** Thay vùng đang chọn bằng before + (chữ đang chọn | fallback) + after. block: đặt trên dòng riêng. */
  const insert = (before: string, fallback = "", after = "", block = false) => {
    const el = ref.current;
    if (!el) return;
    // Đọc từ ô nhập (không dùng `value`): sau khi chờ tải ảnh, nội dung có thể đã được gõ thêm
    const text = el.value;
    const from = el.selectionStart;
    const to = el.selectionEnd;
    const mid = text.slice(from, to) || fallback;
    const head = text.slice(0, from);
    const tail = text.slice(to);
    const pre = block && head && !head.endsWith("\n\n") ? (head.endsWith("\n") ? "\n" : "\n\n") : "";
    const post = block && !tail.startsWith("\n") ? "\n\n" : "";
    onChange(head + pre + before + mid + after + post + tail);
    const start = from + pre.length + before.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start, start + mid.length);
    });
  };

  const addImages = async (files: File[]) => {
    if (!files.length) return;
    setErr("");
    setBusy(true);
    const marks: string[] = [];
    for (const file of files) {
      if (file.size > MAX_BYTES) {
        setErr(`${file.name}: ảnh tối đa 5 MB.`);
        continue;
      }
      const r = await uploadImage(file);
      if (r.error || !r.url) setErr(`${file.name}: ${r.error}`);
      else marks.push(`![](${r.url})`);
    }
    setBusy(false);
    if (marks.length) insert(marks.join("\n\n"), "", "", true);
  };

  const tools: [LucideIcon, string, () => void][] = [
    [Heading2, "Tiêu đề mục", () => insert("## ", "Tiêu đề mục", "", true)],
    [Heading3, "Tiêu đề phụ", () => insert("### ", "Tiêu đề phụ", "", true)],
    [Bold, "Chữ đậm", () => insert("**", "chữ đậm", "**")],
    [List, "Danh sách", () => insert("- ", "Mục danh sách", "", true)],
    [Link2, "Liên kết", () => insert("[", "tên liên kết", "](https://)")],
    [Minus, "Đường kẻ ngang", () => insert("---", "", "", true)],
  ];

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="post-body" className="text-[13px] font-medium text-a-muted">Nội dung</label>
      <div className="flex flex-wrap items-center gap-1">
        {tools.map(([icon, title, run]) => <Btn key={title} kind="quiet" icon={icon} title={title} onClick={run} />)}
        <label className="inline-flex h-[38px] cursor-pointer items-center gap-2 rounded-md border border-a-line px-3 text-sm font-medium hover:bg-a-hover focus-within:ring-2 focus-within:ring-a-link">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />} Chèn ảnh
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={busy} onChange={(e) => { addImages([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </label>
      </div>
      <textarea id="post-body" ref={ref} rows={16} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} h-auto py-2 leading-6`} />
      <span className="text-xs text-a-muted">“##” là tiêu đề mục (tự vào mục lục), “-” là danh sách. Ghi chú thích ảnh trong ngoặc vuông: ![chú thích](…).</span>
      {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
    </div>
  );
}

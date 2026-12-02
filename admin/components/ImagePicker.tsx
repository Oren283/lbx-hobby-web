"use client";
import { useState } from "react";
import { ImageUp, Loader2, X } from "lucide-react";
import { useAdmin } from "@/lib/store";
import { Thumb } from "./ui";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Chọn MỘT ảnh (danh mục, ảnh bìa…): tải lên ngay khi chọn (POST /admin/uploads), trả URL qua onChange.
 * Đối tượng chỉ đổi khi bấm "Lưu" ở form. value = "" nghĩa là chưa có ảnh.
 */
export function ImagePicker({ value, onChange, size = 96, label = "ảnh" }: { value: string; onChange: (url: string) => void; size?: number; label?: string }) {
  const { uploadImage } = useAdmin();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pick = async (file: File | undefined) => {
    if (!file) return;
    // Kiểm tra nhanh ở trình duyệt; server vẫn kiểm tra lại theo nội dung file
    if (file.size > MAX_BYTES) return setErr(`${file.name}: ảnh tối đa 5 MB.`);
    setErr("");
    setBusy(true);
    const r = await uploadImage(file);
    setBusy(false);
    if (r.error || !r.url) return setErr(`${file.name}: ${r.error}`);
    onChange(r.url);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-3">
        <div className="relative">
          <Thumb s={size} src={value || undefined} alt={label} />
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center rounded-md bg-black/35" aria-label="Đang tải ảnh lên">
              <Loader2 size={22} className="animate-spin text-white" />
            </div>
          )}
          {value && !busy && (
            <button type="button" onClick={() => onChange("")} title={`Bỏ ${label}`} aria-label={`Bỏ ${label}`} className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-black/55 text-white">
              <X size={13} />
            </button>
          )}
        </div>
        <label className="inline-flex h-[38px] cursor-pointer items-center gap-2 rounded-md border border-a-line px-3 text-sm font-medium hover:bg-a-hover focus-within:ring-2 focus-within:ring-a-link">
          <ImageUp size={16} /> {value ? `Đổi ${label}` : `Chọn ${label}`}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </div>
      <span className="text-xs text-a-muted">JPG, PNG hoặc WEBP, tối đa 5 MB.</span>
      {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
    </div>
  );
}

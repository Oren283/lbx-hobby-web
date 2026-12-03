"use client";
import { useEffect, useState } from "react";
import { cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { inputCls, pill } from "@/components/ui";

/**
 * Đổi mật khẩu (PATCH /me/password, API.md §6.1).
 * Tài khoản tạo bằng Google chưa có mật khẩu → "Đặt mật khẩu", không hỏi mật khẩu hiện tại.
 */
export default function ChangePassword() {
  const { hasPassword, changePassword } = useShop();
  const [has, setHas] = useState<boolean | null | undefined>(undefined); // undefined = đang tải, null = lỗi tải
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    hasPassword().then((v) => live && setHas(v));
    return () => {
      live = false;
    };
  }, [hasPassword]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setF({ ...f, [k]: e.target.value });
    setErr("");
    setDone("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (has && !f.current) return setErr("Vui lòng nhập mật khẩu hiện tại.");
    if (f.next.length < 8) return setErr("Mật khẩu mới tối thiểu 8 kí tự.");
    if (f.next !== f.again) return setErr("Mật khẩu nhập lại không khớp.");
    if (has && f.next === f.current) return setErr("Mật khẩu mới phải khác mật khẩu hiện tại.");
    setBusy(true);
    const r = await changePassword(has ? f.current : "", f.next);
    setBusy(false);
    if (r) return setErr(r);
    setDone(has ? "Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất." : "Đã đặt mật khẩu. Từ giờ bạn có thể đăng nhập bằng email và mật khẩu, hoặc tiếp tục dùng Google.");
    setF({ current: "", next: "", again: "" });
    setHas(true);
  };

  const title = has === false ? "Đặt mật khẩu" : "Đổi mật khẩu";
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-medium text-accent">{title}</h1>
      {has === undefined ? (
        <p className="text-sm text-gray-500">Đang tải…</p>
      ) : (
        <form onSubmit={submit} className="flex max-w-[420px] flex-col gap-4">
          {has === false && (
            <p className="rounded-tile bg-page px-3 py-2 text-sm text-gray-600">
              Tài khoản của bạn đăng nhập bằng Google và chưa có mật khẩu. Đặt mật khẩu để đăng nhập được cả bằng email.
            </p>
          )}
          {has !== false && (
            <label className="flex flex-col gap-1.5 text-sm text-gray-700">
              Mật khẩu hiện tại
              <input className={inputCls} type="password" value={f.current} onChange={set("current")} autoComplete="current-password" />
            </label>
          )}
          <label className="flex flex-col gap-1.5 text-sm text-gray-700">
            Mật khẩu mới
            <input className={inputCls} type="password" value={f.next} onChange={set("next")} autoComplete="new-password" placeholder="Tối thiểu 8 kí tự" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm text-gray-700">
            Nhập lại mật khẩu mới
            <input className={inputCls} type="password" value={f.again} onChange={set("again")} autoComplete="new-password" />
          </label>
          {err && <p role="alert" className="text-sm text-brand">{err}</p>}
          {done && <p role="status" className="text-sm text-accent">{done}</p>}
          <button disabled={busy} className={cx(pill("primary"), "w-full disabled:opacity-60 sm:w-fit sm:px-10")}>
            {busy ? "Đang lưu…" : title}
          </button>
        </form>
      )}
    </div>
  );
}

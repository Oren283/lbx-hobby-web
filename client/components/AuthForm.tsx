"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cx } from "@/lib/format";
import { googleEnabled, googleIdToken } from "@/lib/firebase";
import { useShop } from "@/lib/store";
import { inputCls, pill } from "./ui";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const { login, register, loginWithGoogle } = useShop();
  const router = useRouter();
  const [f, setF] = useState({ name: "", email: "", phone: "", pw: "", pw2: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: e.target.value }); setErr(""); };
  const reg = mode === "register";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (reg) {
      if (!f.name.trim()) return setErr("Vui lòng nhập họ tên.");
      if (!/^\S+@\S+\.\S+$/.test(f.email)) return setErr("Email không hợp lệ.");
      if (f.pw.length < 8) return setErr("Mật khẩu tối thiểu 8 kí tự.");
      if (f.pw !== f.pw2) return setErr("Mật khẩu nhập lại không khớp.");
      setBusy(true);
      const r = await register({ name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), pw: f.pw });
      setBusy(false);
      if (r) return setErr(r);
    } else {
      setBusy(true);
      const r = await login(f.email, f.pw);
      setBusy(false);
      if (r) return setErr(r);
    }
    router.push("/tai-khoan");
  };

  const google = async () => {
    if (busy) return;
    setErr("");
    setBusy(true);
    const r = await googleIdToken();
    if ("error" in r) {
      setBusy(false);
      if (r.error) setErr(r.error); // null = tự đóng cửa sổ Google
      return;
    }
    const e = await loginWithGoogle(r.idToken);
    setBusy(false);
    if (e) return setErr(e);
    router.push("/tai-khoan");
  };

  return (
    <div className="flex justify-center px-4 py-12">
      <form onSubmit={submit} className="flex w-full max-w-[460px] flex-col gap-4 rounded-lg bg-white p-6 md:p-9">
        <h1 className="text-center text-[28px] font-medium text-ink-900">{reg ? "Đăng ký tài khoản" : "Đăng nhập"}</h1>
        <p className="-mt-2 text-center text-sm text-gray-500">
          {reg ? "Đã có tài khoản? " : "Chưa có tài khoản? "}
          <Link href={reg ? "/dang-nhap" : "/dang-ky"} className="text-accent">{reg ? "Đăng nhập" : "Đăng ký ngay"}</Link>
        </p>
        {reg && <input className={inputCls} placeholder="Họ và tên" value={f.name} onChange={set("name")} />}
        <input className={inputCls} type="email" placeholder="Email" value={f.email} onChange={set("email")} autoComplete="email" />
        {reg && <input className={inputCls} placeholder="Số điện thoại (tùy chọn)" value={f.phone} onChange={set("phone")} />}
        <input className={inputCls} type="password" placeholder="Mật khẩu" value={f.pw} onChange={set("pw")} autoComplete={reg ? "new-password" : "current-password"} />
        {!reg && (
          <Link href={f.email ? `/quen-mat-khau?email=${encodeURIComponent(f.email.trim())}` : "/quen-mat-khau"} className="-mt-2 self-end text-sm text-accent">
            Quên mật khẩu?
          </Link>
        )}
        {reg && <input className={inputCls} type="password" placeholder="Nhập lại mật khẩu" value={f.pw2} onChange={set("pw2")} autoComplete="new-password" />}
        {err && <p className="text-center text-sm text-brand">{err}</p>}
        <button disabled={busy} className={cx(pill("primary"), "w-full disabled:opacity-60")}>{busy ? "Đang xử lý…" : reg ? "Đăng ký" : "Đăng nhập"}</button>
        {googleEnabled && (
          <>
            <div className="flex items-center gap-3 text-xs text-gray-400" aria-hidden>
              <span className="h-px flex-1 bg-line" /> hoặc <span className="h-px flex-1 bg-line" />
            </div>
            <button
              type="button"
              onClick={google}
              disabled={busy}
              className="flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-line bg-white text-[15px] font-medium text-ink-800 transition-colors hover:bg-page disabled:opacity-60"
            >
              <GoogleLogo /> {reg ? "Đăng ký với Google" : "Đăng nhập với Google"}
            </button>
          </>
        )}
        {!reg && process.env.NODE_ENV !== "production" && (
          <p className="rounded-tile bg-page px-3 py-2 text-center text-xs text-gray-500">
            Tài khoản demo: <b>khach@lbxhobby.vn</b> / <b>12345678</b>
          </p>
        )}
      </form>
    </div>
  );
}

/** Logo "G" chính thức của Google (màu thương hiệu Google theo hướng dẫn nút đăng nhập, không phải token của shop). */
function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { inputCls, pill } from "./ui";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const { login, register } = useShop();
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
        {reg && <input className={inputCls} type="password" placeholder="Nhập lại mật khẩu" value={f.pw2} onChange={set("pw2")} autoComplete="new-password" />}
        {err && <p className="text-center text-sm text-brand">{err}</p>}
        <button disabled={busy} className={cx(pill("primary"), "w-full disabled:opacity-60")}>{busy ? "Đang xử lý…" : reg ? "Đăng ký" : "Đăng nhập"}</button>
        {!reg && process.env.NODE_ENV !== "production" && (
          <p className="rounded-tile bg-page px-3 py-2 text-center text-xs text-gray-500">
            Tài khoản demo: <b>khach@lbxhobby.vn</b> / <b>12345678</b>
          </p>
        )}
      </form>
    </div>
  );
}

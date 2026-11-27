"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogIn } from "lucide-react";
import { ROLES } from "@/lib/data";
import { Logo } from "@/components/Logo";
import { DEMO_PASSWORD, PAGE_PATH, useAdmin } from "@/lib/store";
import { Btn, Field, inputCls } from "@/components/ui";

export default function AdminLogin() {
  const { login, user, ready, staff } = useAdmin();
  const router = useRouter();
  const [email, setEmail] = useState("owner@lbxhobby.vn");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    if (ready && user) router.replace(PAGE_PATH[ROLES[user.role].pages[0]]);
  }, [ready, user, router]);
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const r = login(email, pw);
          if (r) setErr(r);
        }}
        className="flex w-full max-w-[400px] flex-col gap-4 rounded-[10px] border border-a-line bg-a-surface p-7"
      >
        <span className="w-fit rounded-md bg-white px-2 py-1"><Logo /></span>
        <div>
          <h1 className="text-[22px] font-semibold">Đăng nhập quản trị</h1>
          <p className="text-sm text-a-muted">Dành cho nhân viên LBX HOBBY</p>
        </div>
        <Field label="Email">
          <select value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls}>
            {staff.map((s) => <option key={s.id} value={s.email}>{s.email} · {ROLES[s.role].label}</option>)}
          </select>
        </Field>
        <Field label="Mật khẩu">
          <input type="password" value={pw} onChange={(e) => { setPw(e.target.value); setErr(""); }} className={inputCls} autoComplete="current-password" />
        </Field>
        {err && <span className="text-sm text-t-bad">{err}</span>}
        <Btn kind="primary" type="submit" icon={LogIn}>Đăng nhập</Btn>
        <span className="rounded-md bg-a-hover px-3 py-2 text-xs text-a-muted">Demo: chọn tài khoản theo vai trò, mật khẩu <b>{DEMO_PASSWORD}</b></span>
      </form>
    </div>
  );
}

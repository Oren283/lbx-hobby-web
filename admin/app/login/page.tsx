"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogIn } from "lucide-react";
import { ROLES } from "@/lib/data";
import { Logo } from "@/components/Logo";
import { PAGE_PATH, useAdmin } from "@/lib/store";
import { Btn, Field, inputCls } from "@/components/ui";

export default function AdminLogin() {
  const { login, user, ready } = useAdmin();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (ready && user) router.replace(PAGE_PATH[ROLES[user.role].pages[0]]);
  }, [ready, user, router]);
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const r = await login(email, pw);
          setBusy(false);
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
          <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setErr(""); }} className={inputCls} autoComplete="username" placeholder="ten@lbxhobby.vn" required />
        </Field>
        <Field label="Mật khẩu">
          <input type="password" value={pw} onChange={(e) => { setPw(e.target.value); setErr(""); }} className={inputCls} autoComplete="current-password" required />
        </Field>
        {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
        <Btn kind="primary" type="submit" icon={LogIn} disabled={busy || !ready}>{busy ? "Đang đăng nhập…" : "Đăng nhập"}</Btn>
        {process.env.NODE_ENV !== "production" && (
          <span className="rounded-md bg-a-hover px-3 py-2 text-xs text-a-muted">
            Dữ liệu seed (<code>npm run seed</code> trong server/): <b>owner@</b>, quanly@, banhang@, kho@, bientap@lbxhobby.vn · mật khẩu <b>admin123</b>
          </span>
        )}
      </form>
    </div>
  );
}

"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { cx } from "@/lib/format";
import { useShop } from "@/lib/store";
import { inputCls, pill } from "@/components/ui";

type Step = "email" | "code" | "password";
const STEPS: [Step, string][] = [
  ["email", "Nhập email"],
  ["code", "Xác thực mã"],
  ["password", "Mật khẩu mới"],
];

/**
 * Quên mật khẩu, 3 bước (API.md §6.1):
 * 1. Nhập email → POST /auth/forgot-password gửi mã 6 số.
 * 2. Nhập mã → POST /auth/verify-reset-code. Mã đúng mới sang bước 3 (nhận resetToken).
 * 3. Nhập mật khẩu mới → POST /auth/reset-password với resetToken, thành công thì đăng nhập luôn.
 */
export function ForgotForm({ initialEmail }: { initialEmail: string }) {
  const { requestPasswordReset, verifyResetCode, resetPassword } = useShop();
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [f, setF] = useState({ email: initialEmail, code: "", pw: "", pw2: "" });
  const [token, setToken] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0); // giây còn lại trước khi được gửi lại mã

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = k === "code" ? e.target.value.replace(/\D/g, "").slice(0, 6) : e.target.value;
    setF({ ...f, [k]: v });
    setErr("");
  };

  const send = async () => {
    if (busy || wait > 0) return;
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return setErr("Email không hợp lệ.");
    setBusy(true);
    const r = await requestPasswordReset(f.email);
    setBusy(false);
    if (r.error) return setErr(r.error);
    setStep("code");
    setErr("");
    setF((x) => ({ ...x, code: "" }));
    setWait(r.resendAfter);
    setInfo(`Nếu ${f.email.trim()} đã đăng ký tài khoản, mã xác thực 6 số vừa được gửi tới email này. Mã có hiệu lực ${r.expiresIn} phút. Hãy kiểm tra cả hộp thư Spam.`);
  };

  const verify = async () => {
    if (busy) return;
    if (f.code.length !== 6) return setErr("Mã xác thực gồm 6 chữ số.");
    setBusy(true);
    const r = await verifyResetCode(f.email, f.code);
    setBusy(false);
    if (r.error || !r.resetToken) return setErr(r.error ?? "Mã xác thực không đúng hoặc đã hết hạn.");
    setToken(r.resetToken);
    setStep("password");
    setErr("");
  };

  const save = async () => {
    if (busy) return;
    if (f.pw.length < 8) return setErr("Mật khẩu mới tối thiểu 8 kí tự.");
    if (f.pw !== f.pw2) return setErr("Mật khẩu nhập lại không khớp.");
    setBusy(true);
    const r = await resetPassword(f.email, token, f.pw);
    setBusy(false);
    if (r) return setErr(r);
    router.push("/tai-khoan");
  };

  const restart = () => {
    setStep("email");
    setToken("");
    setErr("");
    setInfo("");
    setF({ ...f, code: "", pw: "", pw2: "" });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === "email") send();
    else if (step === "code") verify();
    else save();
  };

  const at = STEPS.findIndex(([k]) => k === step);
  const sub = { email: "Nhập email đã đăng ký, chúng tôi sẽ gửi mã xác thực.", code: "Nhập mã 6 số trong email để xác thực.", password: "Mã đã được xác thực. Đặt mật khẩu mới cho tài khoản." }[step];
  const label = { email: "Gửi mã xác thực", code: "Xác thực", password: "Cập nhật mật khẩu" }[step];

  return (
    <div className="flex justify-center px-4 py-12">
      <form onSubmit={submit} className="flex w-full max-w-[460px] flex-col gap-4 rounded-lg bg-white p-6 md:p-9">
        <h1 className="text-center text-[28px] font-medium text-ink-900">Quên mật khẩu</h1>

        <ol className="flex items-center justify-center gap-2 text-xs" aria-label="Các bước">
          {STEPS.map(([k, l], i) => (
            <li key={k} className="flex items-center gap-2" aria-current={i === at ? "step" : undefined}>
              {i > 0 && <span className={cx("h-px w-5", i <= at ? "bg-brand" : "bg-line")} />}
              <span
                className={cx(
                  "flex size-6 items-center justify-center rounded-full font-medium",
                  i < at ? "bg-brand text-white" : i === at ? "bg-brand-100 text-brand ring-1 ring-brand" : "bg-page text-gray-400",
                )}
              >
                {i < at ? <Check size={13} /> : i + 1}
              </span>
              <span className={cx("hidden sm:inline", i === at ? "font-medium text-ink-900" : "text-gray-500")}>{l}</span>
            </li>
          ))}
        </ol>

        <p className="-mt-1 text-center text-sm text-gray-500">{sub}</p>

        <input
          className={cx(inputCls, step !== "email" && "bg-page text-gray-500")}
          type="email"
          placeholder="Email"
          aria-label="Email"
          value={f.email}
          onChange={set("email")}
          readOnly={step !== "email"}
          autoComplete="email"
        />

        {step === "code" && (
          <>
            {info && <p role="status" className="rounded-tile bg-page px-3 py-2 text-sm text-gray-600">{info}</p>}
            <input
              className={cx(inputCls, "text-center text-lg tracking-[0.5em]")}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="Mã 6 số"
              aria-label="Mã xác thực 6 số"
              value={f.code}
              onChange={set("code")}
              autoFocus
            />
          </>
        )}

        {step === "password" && (
          <>
            <input className={inputCls} type="password" placeholder="Mật khẩu mới (tối thiểu 8 kí tự)" aria-label="Mật khẩu mới" value={f.pw} onChange={set("pw")} autoComplete="new-password" autoFocus />
            <input className={inputCls} type="password" placeholder="Nhập lại mật khẩu mới" aria-label="Nhập lại mật khẩu mới" value={f.pw2} onChange={set("pw2")} autoComplete="new-password" />
          </>
        )}

        {err && <p role="alert" className="text-center text-sm text-brand">{err}</p>}
        <button disabled={busy} className={cx(pill("primary"), "w-full disabled:opacity-60")}>
          {busy ? "Đang xử lý…" : label}
        </button>

        {step === "code" && (
          <div className="flex items-center justify-between text-sm">
            <button type="button" onClick={restart} className="text-gray-500 hover:text-brand">
              Đổi email
            </button>
            <button type="button" onClick={send} disabled={busy || wait > 0} className="text-accent disabled:text-gray-400">
              {wait > 0 ? `Gửi lại mã sau ${wait}s` : "Gửi lại mã"}
            </button>
          </div>
        )}
        {step === "password" && (
          <button type="button" onClick={restart} className="text-sm text-gray-500 hover:text-brand">
            Làm lại từ đầu
          </button>
        )}

        <p className="text-center text-sm text-gray-500">
          Nhớ mật khẩu rồi? <Link href="/dang-nhap" className="text-accent">Đăng nhập</Link>
        </p>
      </form>
    </div>
  );
}

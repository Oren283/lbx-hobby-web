import type { Metadata } from "next";
import { ForgotForm } from "./ForgotForm";

export const metadata: Metadata = { title: "Quên mật khẩu" };

type Props = { searchParams: Promise<{ email?: string }> };

/** Email điền sẵn khi bấm "Quên mật khẩu?" từ form đăng nhập. */
export default async function Page({ searchParams }: Props) {
  const { email } = await searchParams;
  return <ForgotForm initialEmail={email ?? ""} />;
}

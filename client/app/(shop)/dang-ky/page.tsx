import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";

export const metadata: Metadata = { title: "Đăng ký" };
export default function Page() {
  return <AuthForm mode="register" />;
}

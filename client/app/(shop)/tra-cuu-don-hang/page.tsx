import type { Metadata } from "next";
import { Breadcrumb } from "@/components/ui";
import { LookupView } from "./LookupView";

export const metadata: Metadata = {
  title: "Kiểm tra đơn hàng",
  description: "Tra cứu tình trạng đơn hàng LBX HOBBY bằng mã đơn và số điện thoại hoặc email đặt hàng, không cần đăng nhập.",
};

type Props = { searchParams: Promise<{ code?: string }> };

export default async function OrderLookupPage({ searchParams }: Props) {
  const { code } = await searchParams;
  return (
    <div className="flex flex-col gap-5 px-4 pb-16 pt-5">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Kiểm tra đơn hàng" }]} />
      <LookupView initialCode={typeof code === "string" ? code.toUpperCase().slice(0, 20) : ""} />
    </div>
  );
}

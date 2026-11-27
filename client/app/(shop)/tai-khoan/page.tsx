"use client";
import Link from "next/link";
import { vnd } from "@/lib/format";
import { useShop } from "@/lib/store";

export default function AccountInfo() {
  const { user, orders, wishlist } = useShop();
  if (!user) return null;
  const spent = orders.filter((o) => o.ship === "Đã giao hàng").reduce((s, o) => s + o.total, 0);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-medium text-accent">Thông tin tài khoản</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Đơn hàng", orders.length, "/tai-khoan/don-hang"],
          ["Đã chi tiêu", vnd(spent), "/tai-khoan/don-hang"],
          ["Yêu thích", wishlist.length, "/tai-khoan/yeu-thich"],
        ].map(([l, v, h]) => (
          <Link key={l as string} href={h as string} className="flex flex-col gap-2 rounded-card p-4 shadow-hairline hover:shadow-ring-brand">
            <span className="text-sm text-gray-500">{l}</span>
            <span className="text-xl font-medium">{v}</span>
          </Link>
        ))}
      </div>
      <dl className="grid max-w-[560px] grid-cols-[140px_1fr] gap-y-3 text-[15px]">
        <dt className="text-gray-500">Họ tên</dt><dd>{user.name}</dd>
        <dt className="text-gray-500">Email</dt><dd>{user.email}</dd>
        <dt className="text-gray-500">Số điện thoại</dt><dd>{user.phone || "—"}</dd>
      </dl>
    </div>
  );
}

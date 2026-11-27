import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <span className="text-6xl font-black text-brand">404</span>
      <p className="text-lg">Trang bạn tìm không tồn tại.</p>
      <Link href="/" className="rounded-full bg-brand px-6 py-3 text-white">Về trang chủ</Link>
    </div>
  );
}

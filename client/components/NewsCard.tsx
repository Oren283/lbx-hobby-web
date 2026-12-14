import Link from "next/link";
import { Calendar } from "lucide-react";
import type { Post } from "@/lib/data";
import { Img, pill } from "./ui";

export function NewsCard({ post }: { post: Post }) {
  return (
    <article className="flex min-w-0 flex-col gap-3 overflow-hidden rounded-card bg-white pb-4 shadow-hairline">
      <Link href={`/tin-tuc/${post.slug}`}>
        <Img className="h-[220px] w-full" src={post.cover} alt={post.title} contain />
      </Link>
      <div className="flex flex-col gap-2.5 px-3.5">
        <Link href={`/tin-tuc/${post.slug}`} className="truncate text-[15px] font-medium leading-[22px] hover:text-brand">{post.title}</Link>
        <span className="truncate text-xs leading-[18px] text-gray-500">{post.excerpt}</span>
        <div className="flex items-center justify-between py-1.5">
          <span className="flex items-center gap-1.5 text-xs text-gray-400">
            <Calendar size={13} /> {post.date}
          </span>
          <Link href={`/tin-tuc/${post.slug}`} className={pill("tertiary")}>Xem chi tiết</Link>
        </div>
      </div>
    </article>
  );
}

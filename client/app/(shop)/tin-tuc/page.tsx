import type { Metadata } from "next";
import { NewsCard } from "@/components/NewsCard";
import { Breadcrumb } from "@/components/ui";
import { publishedPosts } from "@/lib/catalog";

export const metadata: Metadata = { title: "Tin tức" };

export default function NewsPage() {
  return (
    <div className="flex flex-col gap-6 px-4 pb-16 pt-5">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Tin tức" }]} />
      <h1 className="text-center text-[28px] font-medium text-ink-900 md:text-[32px]">Hobby News</h1>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 tab:grid-cols-4">
        {publishedPosts().map((n) => <NewsCard key={n.slug} post={n} />)}
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Calendar } from "lucide-react";
import { Breadcrumb, Img } from "@/components/ui";
import { getPost, getPosts } from "@/lib/catalog";

type Props = { params: Promise<{ slug: string }> };

/** Prerender bài đã đăng lúc build; bài mới render lần đầu khi có người mở (ISR 60 giây). */
export async function generateStaticParams() {
  return (await getPosts(50)).map((p) => ({ slug: p.slug }));
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getPost((await params).slug))?.title ?? "Tin tức" };
}

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const [post, latest] = await Promise.all([getPost(slug), getPosts(5)]);
  if (!post) notFound();
  const others = latest.filter((p) => p.slug !== post.slug).slice(0, 4);
  return (
    <div className="flex flex-col gap-5 px-4 pb-16 pt-5">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Tin tức", href: "/tin-tuc" }, { label: post.title }]} />
      <div className="flex flex-col gap-6 lg:flex-row">
        <article className="flex flex-1 flex-col gap-5 rounded-lg bg-white p-5 md:p-8">
          <h1 className="text-2xl font-medium leading-snug md:text-[30px] md:leading-[42px]">{post.title}</h1>
          <span className="flex items-center gap-1.5 text-sm text-gray-400"><Calendar size={14} /> {post.date} · {post.author}</span>
          <Img className="h-[260px] w-full rounded-card md:h-[420px]" icon={48} />
          {post.body.map((t, i) => <p key={i} className="text-[15px] leading-7 text-gray-700">{t}</p>)}
        </article>
        <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[360px]">
          <span className="text-2xl font-medium">TIN MỚI NHẤT</span>
          {others.map((o) => (
            <Link key={o.slug} href={`/tin-tuc/${o.slug}`} className="flex gap-3 rounded-card bg-white p-3 shadow-hairline hover:shadow-ring-brand">
              <Img className="size-20 rounded-tile" icon={20} />
              <span className="flex flex-col gap-1"><span className="line-clamp-2 text-sm font-medium">{o.title}</span><span className="text-xs text-gray-400">{o.date}</span></span>
            </Link>
          ))}
        </aside>
      </div>
    </div>
  );
}

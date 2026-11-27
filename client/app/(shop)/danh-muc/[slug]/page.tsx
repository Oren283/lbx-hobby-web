import type { Metadata } from "next";
import Link from "next/link";
import { CATEGORIES } from "@/lib/data";
import { Breadcrumb, Img } from "@/components/ui";
import { categoryName, getCategory, productsIn } from "@/lib/catalog";
import { CategoryView } from "./CategoryView";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: categoryName(slug) };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { q } = await searchParams;
  const cat = getCategory(slug);
  const kids = cat ? CATEGORIES.filter((c) => c.parent === cat.id && c.visible) : [];
  const tiles = kids.length ? kids.slice(0, 4) : CATEGORIES.filter((c) => ["bandai-hobby", "model-kit", "metal-build", "dung-cu"].includes(c.slug));
  const title = q ? `Kết quả tìm kiếm “${q}”` : categoryName(slug);
  return (
    <div className="flex flex-col gap-5 px-4 pb-28 pt-5">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: categoryName(slug) }]} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
        {tiles.map((t) => (
          <Link key={t.id} href={`/danh-muc/${t.slug}`} className="flex h-[150px] flex-col items-center justify-center gap-3.5 rounded-tile bg-white shadow-hairline hover:shadow-ring-brand md:h-[180px]">
            <Img className="h-[90px] w-[100px] rounded-tile md:h-[110px] md:w-[125px]" icon={28} />
            <span className="px-2.5 text-center text-sm font-medium leading-none md:text-[17px]">{t.name}</span>
          </Link>
        ))}
      </div>
      <CategoryView key={slug + (q ?? "")} title={title} products={productsIn(slug, q)} />
    </div>
  );
}

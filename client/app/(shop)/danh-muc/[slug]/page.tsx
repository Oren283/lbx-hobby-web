import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumb, Img } from "@/components/ui";
import { categoryName, getCategories, productsIn } from "@/lib/catalog";
import { CategoryView } from "./CategoryView";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: categoryName(slug, await getCategories()) };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { q } = await searchParams;
  const [categories, products] = await Promise.all([getCategories(), productsIn(slug, q)]);
  const cat = categories.find((c) => c.slug === slug);
  const kids = cat ? categories.filter((c) => c.parent === cat.id) : [];
  const tiles = kids.length ? kids : categories.filter((c) => ["bandai-hobby", "model-kit", "metal-build", "dung-cu"].includes(c.slug));
  const name = categoryName(slug, categories);
  // Breadcrumb: các danh mục tổ tiên (cây nhiều cấp), gốc trước
  const ancestors: { label: string; href: string }[] = [];
  for (let p = cat?.parent; p && ancestors.length < 5; ) {
    const c = categories.find((x) => x.id === p);
    if (!c) break;
    ancestors.unshift({ label: c.name, href: `/danh-muc/${c.slug}` });
    p = c.parent;
  }
  const title = q ? `Kết quả tìm kiếm “${q}”` : name;
  return (
    <div className="flex flex-col gap-5 px-4 pb-28 pt-5">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, ...ancestors, { label: name }]} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
        {tiles.map((t) => (
          <Link key={t.id} href={`/danh-muc/${t.slug}`} className="flex h-[150px] flex-col items-center justify-center gap-3.5 rounded-tile bg-white shadow-hairline hover:shadow-ring-brand md:h-[180px]">
            <Img className="h-[90px] w-[100px] rounded-tile md:h-[110px] md:w-[125px]" icon={28} src={t.image} alt={t.name} sizes="125px" />
            <span className="px-2.5 text-center text-sm font-medium leading-none md:text-[17px]">{t.name}</span>
          </Link>
        ))}
      </div>
      <CategoryView
        key={slug + (q ?? "")}
        title={title}
        products={products}
        intro={
          !q && cat?.description ? (
            <div className="whitespace-pre-line px-1 text-[15px] leading-[1.7] text-ink-900">
              {cat.description.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
                part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
              )}
            </div>
          ) : null
        }
      />
    </div>
  );
}

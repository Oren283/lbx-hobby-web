import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumb, Img } from "@/components/ui";
import { categoryName, getCategories, productsIn } from "@/lib/catalog";
import { CategoryView } from "./CategoryView";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; dm?: string }> };

const PREORDER = "hang-order";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: categoryName(slug, await getCategories()) };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { q, dm } = await searchParams;
  // Hàng Order chọn thêm được danh mục (?dm=slug): chỉ hàng đặt trước của danh mục đó và danh mục con (API.md §6.2 preorder)
  const preorder = slug === PREORDER;
  const categories = await getCategories();
  const sub = preorder ? categories.find((c) => c.slug === dm) : undefined;
  const products = sub ? await productsIn(sub.slug, q, 100, { preorder: true }) : await productsIn(slug, q);
  const cat = categories.find((c) => c.slug === slug);
  const kids = cat ? categories.filter((c) => c.parent === cat.id) : [];
  const subKids = sub ? categories.filter((c) => c.parent === sub.id) : [];
  const tiles = preorder
    ? subKids.length ? subKids : categories.filter((c) => (sub?.parent ? c.parent === sub.parent : !c.parent))
    : kids.length ? kids : categories.filter((c) => ["bandai-hobby", "model-kit", "metal-build", "dung-cu"].includes(c.slug));
  const tileHref = (s: string) => (preorder ? `/danh-muc/${PREORDER}?dm=${s}` : `/danh-muc/${s}`);
  const name = categoryName(slug, categories);
  // Breadcrumb: các danh mục tổ tiên (cây nhiều cấp), gốc trước
  const ancestors: { label: string; href: string }[] = [];
  for (let p = cat?.parent; p && ancestors.length < 5; ) {
    const c = categories.find((x) => x.id === p);
    if (!c) break;
    ancestors.unshift({ label: c.name, href: `/danh-muc/${c.slug}` });
    p = c.parent;
  }
  if (sub) {
    // Breadcrumb: Hàng Order › các danh mục tổ tiên của danh mục đang chọn
    for (let p: string | undefined = sub.parent, n = 0; p && n < 5; n++) {
      const c = categories.find((x) => x.id === p);
      if (!c) break;
      ancestors.unshift({ label: c.name, href: tileHref(c.slug) });
      p = c.parent;
    }
    ancestors.unshift({ label: name, href: `/danh-muc/${PREORDER}` });
  }
  const title = q ? `Kết quả tìm kiếm “${q}”` : sub ? `${name} · ${sub.name}` : name;
  return (
    <div className="flex flex-col gap-5 px-4 pb-28 pt-5">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, ...ancestors, { label: sub?.name ?? name }]} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
        {tiles.map((t) => (
          <Link key={t.id} href={tileHref(t.slug)} className={`flex h-[150px] flex-col items-center justify-center gap-3.5 rounded-tile bg-white hover:shadow-ring-brand md:h-[180px] ${t.slug === dm ? "shadow-ring-brand" : "shadow-hairline"}`}>
            <Img className="h-[90px] w-[100px] rounded-tile md:h-[110px] md:w-[125px]" icon={28} src={t.image} alt={t.name} sizes="125px" />
            <span className="px-2.5 text-center text-sm font-medium leading-none md:text-[17px]">{t.name}</span>
          </Link>
        ))}
      </div>
      <CategoryView
        key={slug + (sub?.slug ?? "") + (q ?? "")}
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

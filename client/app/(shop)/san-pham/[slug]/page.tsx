import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleDollarSign, Package, ShieldCheck, Ticket } from "lucide-react";
import { PRODUCTS } from "@/lib/data";
import { cx } from "@/lib/format";
import { ProductCard } from "@/components/ProductCard";
import { Breadcrumb, Img } from "@/components/ui";
import { categoryName, getProduct, publishedPosts, related, samePriceRange } from "@/lib/catalog";
import { BuyBox } from "./BuyBox";
import { Gallery } from "./Gallery";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return PRODUCTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = getProduct((await params).slug);
  return { title: p?.name ?? "Sản phẩm" };
}

function Sidebar() {
  const perks = [
    [Package, "Dịch vụ đóng gói riêng", true],
    [CircleDollarSign, "Tích điểm đặc quyền", false],
    [ShieldCheck, "Quà tặng bí mật", true],
    [Ticket, "Mã giảm giá đặc quyền", false],
  ] as const;
  const news = publishedPosts()[0];
  const head = "whitespace-nowrap text-2xl font-medium leading-none xl:text-[30px]";
  return (
    <aside className="flex w-full shrink-0 flex-col gap-5 xl:w-[370px]">
      <span className={head}>ƯU ĐÃI THÀNH VIÊN</span>
      <div>
        {perks.map(([I, t, solid], n) => (
          <div key={t} className={cx("flex items-center gap-4 py-[18px]", n > 0 && "border-t border-line")}>
            <span className={cx("flex size-[38px] items-center justify-center rounded-full", solid ? "bg-brand text-white" : "bg-white text-brand shadow-ring-brand")}>
              <I size={20} />
            </span>
            <span className="text-[15px] font-semibold">{t}</span>
          </div>
        ))}
      </div>
      <span className={head}>TIN MỚI NHẤT</span>
      <Link href={`/tin-tuc/${news.slug}`} className="flex flex-col gap-3">
        <Img className="h-[260px] w-full rounded-tile xl:h-[360px]" icon={40} />
        <span className="text-[15px] leading-6 hover:text-brand">{news.title}</span>
      </Link>
    </aside>
  );
}

function Related({ title, items }: { title: string; items: ReturnType<typeof related> }) {
  return (
    <section className="flex flex-col gap-2.5 px-4 pb-10 pt-12">
      <h2 className="flex h-[76px] items-center justify-center bg-white text-[26px] font-medium text-accent md:text-[36px]">{title}</h2>
      {items.length ? (
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 tab:grid-cols-4">
          {items.map((p) => <ProductCard key={p.sku} p={p} />)}
        </div>
      ) : (
        <span className="p-2.5 text-sm text-gray-500">Hiện tại chưa có sản phẩm liên quan !...</span>
      )}
    </section>
  );
}

export default async function ProductPage({ params }: Props) {
  const p = getProduct((await params).slug);
  if (!p) notFound();
  return (
    <div>
      <div className="p-4">
        <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: categoryName(p.category), href: `/danh-muc/${p.category}` }, { label: p.name }]} />
      </div>
      <div className="flex flex-col items-stretch px-4 tab:flex-row">
        <Gallery p={p} />
        <div className="flex min-w-0 flex-1 flex-col gap-8 bg-white px-4 pb-[30px] pt-6 xl:flex-row">
          <BuyBox p={p} />
          <Sidebar />
        </div>
      </div>
      <Related title="Sản phẩm liên quan" items={related(p)} />
      <Related title="Sản phẩm cùng phân khúc" items={samePriceRange(p)} />
    </div>
  );
}

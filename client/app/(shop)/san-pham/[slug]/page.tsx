import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleDollarSign, Package, ShieldCheck, Ticket } from "lucide-react";
import type { Post, Product } from "@/lib/data";
import { cx } from "@/lib/format";
import { ProductCard } from "@/components/ProductCard";
import { Breadcrumb, Img } from "@/components/ui";
import { getPosts, getProduct, getStores, productSlugs, related, samePriceRange } from "@/lib/catalog";
import { BuyBox } from "./BuyBox";
import { Gallery } from "./Gallery";

type Props = { params: Promise<{ slug: string }> };

/** Prerender sản phẩm đang có lúc build; sản phẩm mới render lần đầu khi có người mở (ISR 60 giây, xem lib/catalog.ts). */
export async function generateStaticParams() {
  return (await productSlugs()).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  return { title: p?.name ?? "Sản phẩm" };
}

function Sidebar({ news }: { news?: Post }) {
  const perks = [
    [Package, "Dịch vụ đóng gói riêng", true],
    [CircleDollarSign, "Tích điểm đặc quyền", false],
    [ShieldCheck, "Quà tặng bí mật", true],
    [Ticket, "Mã giảm giá đặc quyền", false],
  ] as const;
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
      {news && <Link href={`/tin-tuc/${news.slug}`} className="flex flex-col gap-3">
        <Img className="h-[260px] w-full rounded-tile xl:h-[360px]" icon={40} />
        <span className="text-[15px] leading-6 hover:text-brand">{news.title}</span>
      </Link>}
    </aside>
  );
}

function Related({ title, items }: { title: string; items: Product[] }) {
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
  const { slug } = await params;
  const p = await getProduct(slug);
  if (!p) notFound();
  const [rel, same, stores, [news]] = await Promise.all([related(slug), samePriceRange(slug), getStores(), getPosts(1)]);
  return (
    <div>
      <div className="p-4">
        <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, ...(p.categoryPath.length ? p.categoryPath.map((c) => ({ label: c.name, href: `/danh-muc/${c.slug}` })) : [{ label: p.category, href: `/danh-muc/${p.category}` }]), { label: p.name }]} />
      </div>
      <div className="flex flex-col items-stretch px-4 tab:flex-row">
        <Gallery p={p} />
        <div className="flex min-w-0 flex-1 flex-col gap-8 bg-white px-4 pb-[30px] pt-6 xl:flex-row">
          <BuyBox p={p} stores={stores} />
          <Sidebar news={news} />
        </div>
      </div>
      {p.description.trim() && (
        <section className="flex flex-col gap-2.5 px-4 pt-12">
          <h2 className="flex h-[76px] items-center justify-center bg-white text-[26px] font-medium text-accent md:text-[36px]">Thông tin sản phẩm</h2>
          {/* Chữ thuần: giữ xuống dòng, không render HTML từ dữ liệu */}
          <div className="whitespace-pre-line break-words bg-white px-4 py-6 text-[15px] leading-7 text-ink-800 md:px-8">{p.description.trim()}</div>
        </section>
      )}
      <Related title="Sản phẩm liên quan" items={rel} />
      <Related title="Sản phẩm cùng phân khúc" items={same} />
    </div>
  );
}

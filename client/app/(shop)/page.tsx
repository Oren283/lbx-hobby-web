import Link from "next/link";
import { ArrowRight, ImageIcon, Play, Tag, ThumbsUp, Truck } from "lucide-react";
import { BRAND_TILES } from "@/lib/data";
import { Logo } from "@/components/Logo";
import { ProductCard } from "@/components/ProductCard";
import { NewsCard } from "@/components/NewsCard";
import { Img, SectionHead } from "@/components/ui";
import { productsIn, publishedPosts, visibleProducts } from "@/lib/catalog";

function TikTokHero() {
  const stats = [["645", "Đang Follow"], ["46.3K", "Follower"], ["801K", "Thích"]];
  return (
    <section className="flex justify-center bg-linear-to-r from-hero-from to-hero-to px-4 py-10">
      <div className="flex w-full max-w-[1160px] flex-col gap-[18px] rounded-xl bg-white p-5 md:px-7 md:pb-6 md:pt-7">
        <div className="flex items-center gap-5">
          <div className="flex size-[84px] shrink-0 items-center justify-center overflow-hidden rounded-full shadow-hairline">
            <div className="scale-[0.625]"><Logo /></div>
          </div>
          <div className="flex flex-1 flex-col gap-2">
            <span className="text-lg font-semibold leading-none md:text-[22px]">lbxhobby.store</span>
            <div className="flex gap-6">
              {stats.map(([v, l]) => (
                <div key={l} className="flex flex-col gap-1">
                  <span className="text-base font-semibold leading-none">{v}</span>
                  <span className="whitespace-nowrap text-xs leading-none text-gray-500">{l}</span>
                </div>
              ))}
            </div>
            <span className="hidden text-sm text-gray-700 sm:block">LBX HOBBY XIN CHÀO ! Niềm vui của bạn mình là sự hài lòng của các bạn 🥰</span>
          </div>
        </div>
        <div className="no-scrollbar flex gap-2.5 overflow-x-auto">
          {["6694", "9811", "15.2K", "12.8K", "8.4K"].map((v) => (
            <div key={v} className="relative flex h-[200px] min-w-[150px] flex-1 items-center justify-center rounded-card bg-video md:h-[260px]">
              <ImageIcon size={36} strokeWidth={1.5} className="text-slate-ph" />
              <span className="absolute bottom-3 left-2.5 flex items-center gap-1 text-xs font-medium text-white">
                <Play size={12} fill="white" /> {v}
              </span>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-0.5">
            <span className="text-lg font-bold leading-none">TikTok</span>
            <span className="text-[11px] text-gray-500">Bản Quyền của TikTok · Bảo lưu mọi quyền</span>
          </div>
          <a href="https://www.tiktok.com/" target="_blank" rel="noreferrer" className="rounded-card bg-tiktok px-7 py-3 text-[15px] font-semibold text-white">
            Mở TikTok
          </a>
        </div>
      </div>
    </section>
  );
}

function Services() {
  const s = [
    [Truck, "GIAO HỎA TỐC", "Nội thành Hà Nội trong 4h"],
    [Tag, "DEAL HOT BÙNG NỔ", "Flash sale giảm giá cực sốc"],
    [ThumbsUp, "HỖ TRỢ 24/7", "Hỗ trợ khách hàng 24/7"],
  ] as const;
  return (
    <section className="flex flex-wrap justify-between gap-5 bg-white px-5 py-[22px] md:px-10">
      {s.map(([I, t, d]) => (
        <div key={t} className="flex items-center gap-3.5">
          <I size={30} strokeWidth={1.5} className="text-gray-700" />
          <div className="flex flex-col gap-1.5">
            <span className="whitespace-nowrap text-[15px] font-semibold leading-none">{t}</span>
            <span className="whitespace-nowrap text-[13px] leading-none text-gray-500">{d}</span>
          </div>
        </div>
      ))}
    </section>
  );
}

function Brands() {
  const rows = [BRAND_TILES.slice(0, 8), BRAND_TILES.slice(8)];
  return (
    <section className="flex flex-col gap-6 bg-white px-4 py-7">
      {rows.map((r, i) => (
        <div key={i} className="no-scrollbar flex gap-3 overflow-x-auto">
          {r.map(([label, href]) => (
            <Link key={label} href={href} className="group flex min-w-[110px] flex-1 flex-col items-center gap-2.5">
              <Img className="size-24 rounded-lg transition-shadow group-hover:shadow-ring-brand" icon={32} />
              <span className="text-center text-[13px] leading-[18px] text-gray-700 group-hover:text-brand">{label}</span>
            </Link>
          ))}
        </div>
      ))}
    </section>
  );
}

function ProductSection({ title, sub, slug }: { title: string; sub?: string; slug: string }) {
  const items = productsIn(slug).slice(0, 4);
  return (
    <section className="flex flex-col gap-[22px] bg-white px-4 py-[30px]">
      <SectionHead title={title} sub={sub} href={`/danh-muc/${slug}`} />
      {items.length ? (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3 tab:grid-cols-4">
          {items.map((p) => <ProductCard key={p.sku} p={p} />)}
        </div>
      ) : (
        <span className="px-2.5 text-[13px] text-gray-500">Sản phẩm đang được cập nhật...</span>
      )}
    </section>
  );
}

function Marketplaces() {
  const m = [
    ["♪", "bg-ink-900", "TikTok Shop", "Mua sản phẩm chính hãng trên TikTok Shop LBX HOBBY"],
    ["S", "bg-shopee", "Shopee", "Mua nhanh trên Shopee LBX HOBBY – giao hàng toàn quốc"],
  ];
  return (
    <section className="flex flex-col items-center gap-6 px-4 pb-10 pt-5">
      <h2 className="text-[26px] font-medium leading-none text-accent md:text-[32px]">Mua sắm trên sàn</h2>
      <div className="flex w-full flex-col gap-4 md:flex-row">
        {m.map(([g, bg, t, d]) => (
          <a key={t} href="#" className="flex min-h-[106px] flex-1 items-center gap-[18px] rounded-lg bg-white p-[22px] shadow-hairline hover:shadow-ring-brand">
            <span className={`flex size-[60px] shrink-0 items-center justify-center rounded-xl text-[28px] font-bold text-white ${bg}`}>{g}</span>
            <span className="flex flex-1 flex-col gap-1">
              <span className="text-lg font-semibold leading-none">{t}</span>
              <span className="text-[13px] text-gray-500">{d}</span>
            </span>
            <ArrowRight size={20} className="text-gray-700" />
          </a>
        ))}
      </div>
    </section>
  );
}

export default function HomePage() {
  const featured = visibleProducts().filter((p) => p.featured).slice(0, 6);
  return (
    <div className="flex flex-col gap-6">
      <TikTokHero />
      <Services />
      <Brands />
      <section className="grid grid-cols-2 gap-2 px-4 md:grid-cols-3 md:gap-3">
        {featured.map((p) => <ProductCard key={p.sku} p={p} />)}
      </section>
      <ProductSection title="Hàng mới về" sub="Bandai" slug="hang-moi-ve" />
      <ProductSection title="CANGDAO" sub="CANGDAO" slug="cangdao" />
      <ProductSection title="MG ( Master Grade ) Bandai" slug="mg" />
      <section className="flex flex-col gap-[22px] bg-white px-4 py-[30px]">
        <SectionHead title="Hobby News" href="/tin-tuc" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 tab:grid-cols-4">
          {publishedPosts().slice(0, 4).map((n) => <NewsCard key={n.slug} post={n} />)}
        </div>
      </section>
      <Marketplaces />
    </div>
  );
}

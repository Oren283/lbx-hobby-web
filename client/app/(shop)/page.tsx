import Link from "next/link";
import { ArrowRight, ImageIcon, Play, Tag, ThumbsUp, Truck } from "lucide-react";
import { BRAND_TILES, flattenCategories } from "@/lib/data";
import { Logo } from "@/components/Logo";
import { ProductCard } from "@/components/ProductCard";
import { SpotlightCard } from "@/components/SpotlightCard";
import { NewsCard } from "@/components/NewsCard";
import { Img, SectionHead } from "@/components/ui";
import { featuredProducts, getCategories, getPosts, productsIn } from "@/lib/catalog";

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

/**
 * Ô danh mục trang chủ: lấy từ danh mục admin (đang hiện + "hiện trên menu"), gốc trước rồi tới con, chia 2 hàng.
 * Danh mục thêm/sửa/ẩn trong admin hiện ngay ở đây. API lỗi (danh sách rỗng) thì dùng BRAND_TILES dự phòng.
 */
async function Brands() {
  const cats = (await getCategories()).filter((c) => c.showInMenu);
  const tiles: { label: string; href: string; image?: string }[] = cats.length
    ? flattenCategories(cats).sort((a, b) => a.depth - b.depth).map((t) => t.c).map((c) => ({ label: c.name, href: `/danh-muc/${c.slug}`, image: c.image }))
    : BRAND_TILES.map(([label, href]) => ({ label, href }));
  const half = Math.ceil(tiles.length / 2);
  const rows = [tiles.slice(0, half), tiles.slice(half)].filter((r) => r.length);
  return (
    <section className="flex flex-col gap-6 bg-white px-4 py-7">
      {rows.map((r, i) => (
        <div key={i} className="no-scrollbar flex gap-3 overflow-x-auto">
          {r.map(({ label, href, image }) => (
            <Link key={`${label}|${href}`} href={href} className="group flex min-w-[110px] flex-1 flex-col items-center gap-2.5">
              <Img className="size-24 rounded-lg transition-shadow group-hover:shadow-ring-brand" icon={32} src={image} alt={label} sizes="96px" />
              <span className="text-center text-[13px] leading-[18px] text-gray-700 group-hover:text-brand">{label}</span>
            </Link>
          ))}
        </div>
      ))}
    </section>
  );
}

async function ProductSection({ title, sub, slug }: { title: string; sub?: string; slug: string }) {
  const items = await productsIn(slug, undefined, 4);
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

/** Khoảng giá của block sản phẩm cao cấp (VND). */
const PREMIUM_MIN = 6_000_000;
const PREMIUM_MAX = 25_000_000;

/**
 * Block nổi bật (4 thẻ nhỏ · 1 thẻ lớn ở giữa · 4 thẻ nhỏ), đặt trên "Hàng mới về": chỉ sản phẩm trong khoảng giá
 * (mặc định 6–25 triệu, mới nhất trước). Không có sản phẩm nào thì ẩn block.
 * Thẻ giữa: sản phẩm bật "Nổi bật" trong admin, không có thì mẫu mới nhất. Màn hẹp: thẻ lớn lên đầu, thẻ nhỏ xếp lưới.
 */
async function SpotlightBlock({ title, slug, minPrice, maxPrice }: { title: string; slug: string; minPrice?: number; maxPrice?: number }) {
  const items = await productsIn(slug, undefined, 9, { minPrice, maxPrice });
  if (!items.length) return null;
  const main = items.find((p) => p.featured) ?? items[0];
  const rest = items.filter((p) => p !== main).slice(0, 8);
  return (
    <section className="flex flex-col gap-[22px] px-4 py-[30px]">
      <SectionHead title={title} href={`/danh-muc/${slug}`} />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-2.5 tab:grid-cols-[1fr_1fr_1.9fr_1fr_1fr] tab:grid-rows-2">
        <SpotlightCard p={main} className="col-span-2 md:col-span-4 tab:col-span-1 tab:col-start-3 tab:row-span-2 tab:row-start-1" />
        {rest.map((p) => <ProductCard key={p.sku} p={p} compact />)}
      </div>
    </section>
  );
}

/**
 * Block sản phẩm theo danh mục: mỗi danh mục bật "Trang chủ" trong admin là một block (gồm cả sản phẩm danh mục con),
 * theo thứ tự cây. Độc lập với "Menu": danh mục ẩn khỏi menu vẫn có block được (API.md §8.18).
 */
async function CategorySections() {
  const cats = await getCategories();
  return flattenCategories(cats)
    .filter(({ c }) => c.showOnHome)
    .map(({ c }) => <ProductSection key={c.id} title={c.name} slug={c.slug} />);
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

export default async function HomePage() {
  const [featured, posts] = await Promise.all([featuredProducts(6), getPosts(4)]);
  return (
    <div className="flex flex-col gap-6">
      <TikTokHero />
      <Services />
      <Brands />
      <section className="grid grid-cols-2 gap-2 px-4 md:grid-cols-3 md:gap-3">
        {featured.map((p) => <ProductCard key={p.sku} p={p} />)}
      </section>
      <SpotlightBlock title="Sản phẩm cao cấp" slug="tat-ca" minPrice={PREMIUM_MIN} maxPrice={PREMIUM_MAX} />
      <ProductSection title="Hàng mới về" slug="hang-moi-ve" />
      <CategorySections />
      <section className="flex flex-col gap-[22px] bg-white px-4 py-[30px]">
        <SectionHead title="Hobby News" href="/tin-tuc" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 tab:grid-cols-4">
          {posts.map((n) => <NewsCard key={n.slug} post={n} />)}
        </div>
      </section>
      <Marketplaces />
    </div>
  );
}

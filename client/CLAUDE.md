# CLAUDE.md: LBX HOBBY Storefront (`client/`)

This file provides guidance to Claude Code (claude.ai/code) when working in the **customer-facing storefront**. The admin dashboard is a separate project in `../admin/` with its own `CLAUDE.md`. The backend contract is in `../API.md`.

@AGENTS.md

## Scope and boundaries

- This app is the **customer website only**: browsing, search, product pages, cart, checkout, customer account, news and store locator.
- It is a **standalone project**, with its own `package.json`, `node_modules`, lockfile, `.env` and build. Never import from `../admin` or any path outside this folder. If you need something the admin app has, copy it here and adapt it.
- Admin-only data is deliberately absent from `lib/data.ts`: staff, roles, suppliers, stock moves, cost and inventory logic. Don't add it back. Customer-facing payloads in `API.md` also never contain `cost`, `stock`, `minStock` or `stockOut`.
- Both apps talk to the same backend (`NEXT_PUBLIC_API_URL`) but use different endpoints: this app uses everything in `API.md` §6 and never calls `/admin/*`.

## Commands

Run from `client/`:

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # production build; also type-checks
npm run start        # serve the build on :3000
npm run typecheck    # tsc --noEmit
```

From the repo root, `npm run dev:client` does the same as `npm run dev`, and `npm run dev` starts both apps. There is no test runner or linter. Verify a change with `npm run typecheck`, `npm run build`, and by checking the affected page in the browser.

Environment: copy `.env.example` to `.env.local`. `NEXT_PUBLIC_API_URL` is the backend base, `http://localhost:4000/api/v1`. It is unused until integration.

## Stack

Next.js 16 App Router with Turbopack, React 19, TypeScript `strict`, Tailwind CSS v4 (configured in CSS via `@theme`, so there is **no** `tailwind.config`), lucide-react icons, Lexend and Roboto through `next/font/google` (Vietnamese subset). Next 16 differs from older versions. For example, `params` and `searchParams` are **Promises** that must be awaited, and middleware is `proxy.ts`. Read `node_modules/next/dist/docs/` before using a Next API you are unsure of.

## Project structure

```
client/
├─ app/
│  ├─ layout.tsx            root: fonts, <html lang="vi">, metadata template "%s | LBX HOBBY", <ShopProvider>
│  ├─ globals.css           @import tailwindcss + ./theme.css, base styles
│  ├─ theme.css             design tokens (@theme) – single source for colors/fonts/radii/shadows/breakpoints
│  ├─ not-found.tsx
│  ├─ (shop)/               route group WITH Header + NavBar + Footer + CartDrawer + floating buttons
│  │  ├─ layout.tsx
│  │  ├─ page.tsx                     /                    home
│  │  ├─ danh-muc/[slug]/             /danh-muc/:slug      listing (server page + CategoryView client filters)
│  │  ├─ san-pham/[slug]/             /san-pham/:slug      product (server page + Gallery/BuyBox client parts)
│  │  ├─ dat-hang-thanh-cong/[code]/  order success
│  │  ├─ dang-nhap/, dang-ky/         login / register (AuthForm)
│  │  ├─ tai-khoan/                   account area with its own layout (profile, don-hang, yeu-thich)
│  │  ├─ tin-tuc/, tin-tuc/[slug]/    news
│  │  └─ cua-hang/                    store locator (Google Maps embed)
│  └─ thanh-toan/page.tsx   checkout – OUTSIDE (shop) on purpose: no header/footer, Sapo-style "co-*" theme
├─ components/              shared UI for this app (Header, NavBar, Footer, CartDrawer, ProductCard, NewsCard, AuthForm, Floating, Logo, ui.tsx)
└─ lib/
   ├─ data.ts               types + constants + MOCK data (see header comment)
   ├─ catalog.ts            read-only catalog queries over mock data (visibleProducts, productsIn, related, …)
   ├─ store.tsx             <ShopProvider>/useShop(): cart, auth, orders, wishlist, reviews (localStorage)
   ├─ api.ts                HTTP client for the backend (not wired yet)
   └─ format.ts             vnd(), discountPct(), slugify(), nowVN(), cx()
```

Path alias: `@/*` resolves to `client/*`. Always import via `@/…`.

## Architecture

### Data flow today: mock data and localStorage

- `lib/data.ts` holds the seed data. `lib/catalog.ts` derives catalog views from it. Server Components such as the home, category, product and news pages import these directly, so they render statically. `san-pham/[slug]` and `tin-tuc/[slug]` use `generateStaticParams`.
- `lib/store.tsx` is the **only** place that holds mutable customer state. It persists through `usePersisted(key, initial)` with keys `lbx-cart`, `lbx-user`, `lbx-accounts`, `lbx-orders`, `lbx-wish` and `lbx-reviews`.
- `usePersisted` reads localStorage **after mount**. Guard any auth redirect with `ready` (`if (ready && !user) router.replace("/dang-nhap")`), otherwise users get bounced during hydration.
- `stockOf(sku)` is the sellable quantity: mock stock minus quantities in the customer's non-cancelled orders. The cart and BuyBox clamp quantities to it. Keep that behaviour when you change cart code.
- Order codes, shipping fee (`feeFor`: 29.000₫ for Hà Nội and TP Hồ Chí Minh, otherwise 39.000₫), promo checks (`checkPromo`) and totals are computed in `app/thanh-toan/page.tsx`. The backend will recompute all of these. The client values are only for display.

### Integrating the backend (future work)

Follow `API.md` §9.1. The rules:
1. **Keep the `Shop` context interface unchanged.** Replace the action bodies in `lib/store.tsx` with calls through `request()` from `lib/api.ts`, so pages and components don't change. Actions that become async can return Promises. Update the few callers that need to `await`, such as login, register, place order and cancel.
2. The cart stays in localStorage. The server validates it at `POST /checkout/quote` and `POST /orders`.
3. Server-rendered catalog pages should fetch with `fetch(API_URL + …, { next: { revalidate: 60 } })` instead of importing `catalog.ts`. Replace `generateStaticParams` with ISR, or keep it and fetch the slugs.
4. Map API enum codes to the Vietnamese labels the UI uses (`SHIP_FROM_API`, `PAY_FROM_API`, … in `lib/api.ts`), and ISO dates to `dd/mm/yyyy hh:mm` with `fromIso()`. Do it at the API boundary so components keep working with labels.
5. Show `ApiError.message` directly. It is already in Vietnamese. Show field errors from `error.details.fields` inline.
6. Remove mock-only code (demo account, `ORDERS`/`REVIEWS` merging) once the matching endpoint is live, and delete unused mock exports from `lib/data.ts`.
7. Replace the VietQR `BANK` constant in `thanh-toan/page.tsx` with the `payment.vietqr` data returned by `POST /orders`.

## Coding conventions

- **Server Components by default.** Add `"use client"` only to components that use state, effects, `useShop()` or browser APIs. Split pages the way `san-pham/[slug]` does: a server `page.tsx` for data and metadata, plus small client islands such as `BuyBox` and `Gallery`.
- Dynamic route props: `type Props = { params: Promise<{ slug: string }> }` and `const { slug } = await params`. Add `generateMetadata` for every indexable page.
- Use named exports for components, except `export default` for `page`, `layout` and `not-found` files. Component files are PascalCase. Page-specific components live next to their page, as in `danh-muc/[slug]/CategoryView.tsx`. Components used by more than one page go in `components/`.
- Join class names with `cx(...)` from `lib/format.ts`. Don't add `clsx` or `tailwind-merge`.
- Format money with `vnd(n)`, which gives `8.091.000₫`. Compute discount badges with `discountPct(price, oldPrice)`. Generate slugs with `slugify` (it handles Vietnamese diacritics and đ). Never hand-format these.
- Types come from `lib/data.ts`. Don't redeclare domain types in components.
- Strict TypeScript: no `any`, and no non-null assertions except where the mock data guarantees existence, as in the current `PRODUCTS.find(...)!`.
- Route segments, UI copy and status labels are **Vietnamese**, for example `/danh-muc`, `/san-pham`, `/tai-khoan`, `"Đã giao hàng"`. Code identifiers and comments are English or Vietnamese (match the surrounding file).
- No new dependencies without a clear need. The stack is intentionally small.

## UI/UX guidelines

The design follows the LBX Hobby design system. **Keep the existing look exactly.** Restructuring or refactoring must not change visuals.

- **Use tokens, never raw hex values.** They come from `app/theme.css`:

  | Use | Classes |
  |---|---|
  | Brand red (CTA, price, badges, NavBar) | `bg-brand` / `text-brand`, hover `bg-brand-dark`, light chip `bg-brand-100` |
  | Accent blue (section titles, active tabs, links) | `text-accent` / `bg-accent` |
  | Logo yellow and star ratings | `text-hobby` |
  | Text | `text-ink-900/800/700`, `text-gray-*` |
  | Page background | `bg-page` |
  | Image placeholder | `bg-ph` |
  | Borders | `border-line` |
  | Elevation | `shadow-card` (cards), `shadow-float` (floating buttons), `shadow-hairline`, `shadow-ring-brand` (selected outline) |
  | Radii | `rounded-card` (6px), `rounded-tile` (4px) |
  | Content width | `max-w-page` (1440px), applied once by the `(shop)` layout |
  | Fonts | `font-sans` (Lexend) everywhere, `font-checkout` (Roboto) on the checkout page only |
  | Checkout palette | `co-*` (`bg-co-btn`, `text-co-ink`, `border-co-border`, …), used **only** under `thanh-toan` |

- **Responsive.** Design mobile-first. The custom `tab:` breakpoint (1100px) is where the desktop header and nav appear. Use the standard `sm`/`md`/`lg`/`xl` for grids. Check every change at 375px, around 768px and 1440px.
- **Reuse primitives** from `components/ui.tsx`:

  | Primitive | Use |
  |---|---|
  | `Img` | image, or a placeholder with an icon when there's no `src` |
  | `SectionHead` | blue section title with a "Xem tất cả" link |
  | `Breadcrumb` | breadcrumb trail |
  | `Stars` | star rating |
  | `pill("primary" \| "secondary" \| "tertiary")` | button class names |
  | `inputCls` | text input class names |

  Use `ProductCard` for every product grid or carousel and `NewsCard` for posts.
- **Product cards and prices** always show the current price in brand red, the old price struck through when there is one, and a `-x%` badge from `discountPct`. Out-of-stock products show "Hết hàng" and their add-to-cart is disabled.
- **Cart.** Adding to the cart opens `CartDrawer` (`addToCart(sku, qty, openDrawer = true)`). Quantities are clamped to `stockOf(sku)`.
- **Checkout** has no site header or footer. It shows a summary of the order, delivery method (ship, or pick up at a branch), province-based shipping fee, promo code, and payment by VietQR or COD. VietQR orders show a QR code and a copy button for the order code.
- **Feedback.** Show inline Vietnamese messages near the field or action, as in "Email hoặc mật khẩu không đúng." and "Mã giảm giá đã hết hạn.". Don't use `alert()` in the storefront.
- **Accessibility.** Use semantic elements: a `button` for actions and `Link` for navigation. Icon-only buttons need an `aria-label`. Images need meaningful `alt` text. Keep visible focus styles, and keep text contrast at AA or better on brand red.
- **Images.** These are placeholders today (`Img`/`bg-ph`). When real images arrive, use `next/image` and add the remote host to `images.remotePatterns` in `next.config.ts`.

## Development rules

- Don't break existing flows. After any change, manually check: home → category filters and sort → product page (gallery, reviews, wishlist, add to cart) → cart drawer → checkout (promo `BLACKFRIDAY`, ship vs pickup, VietQR and COD) → success page → account orders (timeline, cancelling a "Chờ xác nhận" order) → wishlist → login and register (demo `khach@lbxhobby.vn` / `12345678`).
- `npm run build` must pass before you finish. It type-checks and prerenders every static route.
- When adding a page, put it under `app/(shop)/` unless it must be full-screen like checkout. Give it `metadata` or `generateMetadata`, add a link from NavBar, Footer or the account menu if users need to reach it, and use the existing tokens and components.
- When adding persisted state, add it to `lib/store.tsx` with a `lbx-` prefixed key, expose it through the `Shop` interface, and note which `API.md` endpoint will replace it.
- When adding a feature that needs data from the server, **add the endpoint to `../API.md` first** (§6, plus a row in §9.1), then implement against mock data in the same shape.
- Keep `lib/data.ts` types aligned with the public models in `API.md` §2.

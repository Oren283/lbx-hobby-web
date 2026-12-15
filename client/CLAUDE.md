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

Environment: copy `.env.example` to `.env.local`. `NEXT_PUBLIC_API_URL` is the backend base (default `http://localhost:4000/api/v1`). It is inlined at build time and is used by both the browser and Server Components.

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
│  │  ├─ danh-muc/[slug]/             /danh-muc/:slug      listing (server page + CategoryView client sort)
│  │  ├─ san-pham/[slug]/             /san-pham/:slug      product (server page + Gallery/BuyBox client parts)
│  │  ├─ dat-hang-thanh-cong/[code]/  order success
│  │  ├─ dang-nhap/, dang-ky/         login / register (AuthForm, with Google button)
│  │  ├─ quen-mat-khau/               forgot password in 3 steps: email → verify 6-digit code → new password (ForgotForm)
│  │  ├─ tai-khoan/                   account area with its own layout (profile, don-hang, yeu-thich, doi-mat-khau)
│  │  ├─ tin-tuc/, tin-tuc/[slug]/    news
│  │  └─ cua-hang/                    store locator (Google Maps embed)
│  └─ thanh-toan/page.tsx   checkout – OUTSIDE (shop) on purpose: no header/footer, Sapo-style "co-*" theme
├─ components/              shared UI for this app (Header, NavBar, Footer, CartDrawer, ProductCard, NewsCard, AuthForm, Floating, Logo, ui.tsx)
└─ lib/
   ├─ data.ts               types + constants (no mock data)
   ├─ catalog.ts            SERVER-ONLY fetches with ISR (getCategories, productsIn, getProduct, related, getStores, getPosts, getPost, …)
   ├─ remote.ts             browser calls to the API (auth, cart prices, quote, orders, wishlist, reviews)
   ├─ mappers.ts            API shape → UI type (enum labels, dates); shared by catalog.ts and remote.ts
   ├─ store.tsx             <ShopProvider>/useShop(): session, cart, orders, wishlist
   ├─ firebase.ts           Google sign-in popup (Firebase Auth, imported lazily) → ID token for POST /auth/google; button hidden when NEXT_PUBLIC_FIREBASE_* is empty
   ├─ api.ts                HTTP client: request(), refreshSession(), ApiError, enum maps, fromIso()
   └─ format.ts             vnd(), discountPct(), slugify(), nowVN(), cx()
```

Path alias: `@/*` resolves to `client/*`. Always import via `@/…`.

## Architecture

### Data flow: backend, with a little localStorage

**The storefront needs the backend running** (`../server` + MongoDB, `npm run seed` once). From the repo root, `npm run dev` starts all three. Demo customer after seeding: `khach@lbxhobby.vn` / `12345678`.

- **Server Components read the catalog through `lib/catalog.ts`**: categories, products, product detail, related and similar-price products, and stores. It uses `fetch(API_URL + …, { next: { revalidate: 60 } })`. List helpers return `[]` on network errors, so `npm run build` passes with the backend down and pages refill within 60s. `getProduct` returns `null` (→ `notFound()`) only on 404. `(shop)/layout.tsx` fetches categories and stores and passes them to `NavBar` and `Footer` as props. Never import `lib/catalog.ts` from a Client Component.
- **The browser talks to the API through `lib/remote.ts` → `lib/api.ts`**, called from `lib/store.tsx` and a few islands (checkout, ChatBot). `lib/mappers.ts` is the only place that turns API shapes (English enum codes, ISO dates, `oldPrice: null`) into the UI types in `lib/data.ts` (Vietnamese labels, `dd/mm/yyyy hh:mm`). Both catalog and remote use it.
- `lib/store.tsx` (`useShop()`) holds customer state:
  - From the server: session (`login`, `register`, `loginWithGoogle`, `logout`, `hasPassword`, `changePassword`, `requestPasswordReset`, `verifyResetCode`, `resetPassword`, restored on load from the `lbx_rt` refresh cookie), `orders` (`/me/orders`), `getOrder(code)` (owner token or the guest's saved access key), `placeOrder`, `cancelOrder`, and the wishlist when logged in.
  - In localStorage: `lbx-cart` (lines `{sku, qty}`), `lbx-wish` (the guest wishlist, merged into the account on login) and `lbx-order-keys` (guest order access keys).
  - Actions return `null` or a Vietnamese error message to show inline.
- **Products have no `stock`.** They have `available` = stock − held (API.md §8.3). `stockOf(sku, fallback)` returns the latest known `available`. The store refetches price and availability for cart lines (`GET /products?skus=`), and `BuyBox` calls `refreshStock` because the product page is cached for 60s. Cart and BuyBox clamp quantities to it.
- **Checkout** shows totals from `POST /checkout/quote`, re-quoted (debounced) when the cart, delivery method, province or applied promo changes. `feeFor` is only a placeholder while the quote loads. `POST /orders` returns the order, the access key and the VietQR data. The QR shows in the checkout modal and again on `/dat-hang-thanh-cong/[code]` while the order is unpaid. The server requires email, so the checkout email field is required.
- `usePersisted` reads localStorage **after mount**, and the session restores asynchronously. Guard auth redirects with `ready` (`if (ready && !user) router.replace("/dang-nhap")`).
- **Admin changes show up immediately.** Every catalog fetch is tagged (`products`, `categories`, `stores`, `posts`; see `tagsFor` in `lib/catalog.ts`). After each admin mutation the server calls `POST /api/revalidate` (`app/api/revalidate/route.ts`, guarded by `REVALIDATE_SECRET`, which must match `server/.env`). The route calls `revalidateTag(tag, { expire: 0 })`, so the next page view is fresh. The 60s ISR remains as a fallback when the server can't reach the storefront. When you add a cached fetch, give it a tag, and map the matching audit target in `server/src/utils/storefront.js`.
- **News** pages, the home "Hobby News" block and the product sidebar read `getPosts` / `getPost` (ISR 60s). Scheduled posts appear once their time passes (on the next revalidation).
- **Reviews** live in the `Reviews` island in `san-pham/[slug]/Gallery.tsx`, which calls `productReviews` / `addReview` from `lib/remote.ts` directly. The server returns the shown reviews and never returns reviewer emails. New reviews are public at once; staff can only reply or hide them in the admin.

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
- **Checkout** has no site header or footer. It shows a summary of the order, delivery method (ship, or pick up at a branch), province-based shipping fee, promo code, and payment by VNPay or COD (the Techcombank VietQR option is hidden from the checkout; the API still supports `VIETQR` and the QR modal code remains). VNPay orders send the browser to VNPay right after `POST /orders`; VNPay returns to `/dat-hang-thanh-cong/[code]?vnp_…`, which forwards the query to `GET /orders/vnpay-return` (via `confirmVnpay`), clears the query and shows the result, with a "Thanh toán qua VNPay" retry button while unpaid.
- **Feedback.** Show inline Vietnamese messages near the field or action, as in "Email hoặc mật khẩu không đúng." and "Mã giảm giá đã hết hạn.". Don't use `alert()` in the storefront.
- **Accessibility.** Use semantic elements: a `button` for actions and `Link` for navigation. Icon-only buttons need an `aria-label`. Images need meaningful `alt` text. Keep visible focus styles, and keep text contrast at AA or better on brand red.
- **Images.** `Img` (`components/ui.tsx`) keeps the `bg-ph` placeholder underneath. With a `src` it renders `next/image` (`fill`, `object-cover`), so pass `alt` and a realistic `sizes`. Product images come from `product.images`, where the first is the cover. Cloudinary URLs are optimized, and `next.config.ts` allows `res.cloudinary.com`, restricted to the shop's account when `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` is set. Any other URL (local dev uploads on `localhost:4000`) is rendered `unoptimized`, because Next 16 refuses to optimize local-IP images. Don't enable `dangerouslyAllowLocalIP`. Category tiles (all children of the category) use `category.image`. Home category tiles are built from the admin categories (visible and `showInMenu`, roots first, split into two rows) with their images; `BRAND_TILES` is only the fallback when the API is down. Home product blocks are one `ProductSection` per category with `showOnHome` (admin "Trang chủ" switch, independent of `showInMenu`), in tree order (API.md §8.18). News covers have no image data yet.

## Development rules

- Don't break existing flows. After any change, manually check: home → category sort → product page (gallery, reviews, wishlist, add to cart) → cart drawer → checkout (promo `FREESHIP` or `NEWMEMBER50`; `BLACKFRIDAY` must show "Mã giảm giá đã hết hạn."; ship vs pickup, VietQR, VNPay sandbox and COD) → success page → account orders (timeline, cancelling a "Chờ xác nhận" order) → wishlist → login and register (demo `khach@lbxhobby.vn` / `12345678`).
- `npm run build` must pass before you finish. It type-checks and prerenders every static route.
- When adding a page, put it under `app/(shop)/` unless it must be full-screen like checkout. Give it `metadata` or `generateMetadata`, add a link from NavBar, Footer or the account menu if users need to reach it, and use the existing tokens and components.
- When adding persisted state, add it to `lib/store.tsx` with a `lbx-` prefixed key, expose it through the `Shop` interface, and note which `API.md` endpoint will replace it.
- When adding a feature that needs data from the server, **add the endpoint to `../API.md` first** (§6, plus a row in §9.1), then implement against mock data in the same shape.
- Keep `lib/data.ts` types aligned with the public models in `API.md` §2.

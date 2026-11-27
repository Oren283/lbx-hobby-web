# CLAUDE.md: LBX HOBBY Admin (`admin/`)

This file provides guidance to Claude Code (claude.ai/code) when working in the **admin dashboard** (back office). The customer storefront is a separate project in `../client/` with its own `CLAUDE.md`. The backend contract is in `../API.md`.

@AGENTS.md

## Scope and boundaries

- This app covers **staff-only back-office work**: orders, products, categories, inventory, suppliers, news, customers, reviews, branches, promotions, staff and permissions, the audit log, and the staff profile.
- It is a **standalone project**, with its own `package.json`, `node_modules`, lockfile, `.env` and build. Never import from `../client` or any path outside this folder. If you need something the storefront has, such as a format helper or a type, copy it here and adapt it.
- It talks to the same backend as the storefront (`NEXT_PUBLIC_API_URL`), but **only** through `/admin/*` endpoints (`API.md` §7), using staff tokens.
- It links out to the storefront through `NEXT_PUBLIC_STORE_URL` (the "Mở website" and "Xem trên website" buttons), and does nothing else with it.

## Commands

Run from `admin/`:

```bash
npm install
npm run dev          # http://localhost:3001
npm run build        # production build; also type-checks
npm run start        # serve the build on :3001
npm run typecheck    # tsc --noEmit
```

From the repo root, `npm run dev:admin` does the same as `npm run dev`, and `npm run dev` starts both apps. There is no test runner or linter. Verify a change with `npm run typecheck`, `npm run build`, and by checking the page in the browser under several roles.

Environment: copy `.env.example` to `.env.local`. `NEXT_PUBLIC_API_URL` is the backend base, unused until integration. `NEXT_PUBLIC_STORE_URL` defaults to `http://localhost:3000`.

Demo login: `owner@`, `quanly@`, `banhang@`, `kho@` or `bientap@lbxhobby.vn`, all with password `admin123`. The "Xem: …" selector in the top bar switches roles without logging out.

## Stack

Next.js 16 App Router with Turbopack, React 19, TypeScript `strict`, Tailwind CSS v4 (configured in CSS, **no** `tailwind.config`), lucide-react, and Lexend through `next/font`. Next 16 differs from older versions: dynamic `params` are Promises, and middleware is `proxy.ts`. Read `node_modules/next/dist/docs/` before using a Next API you are unsure of.

## Project structure

```
admin/
├─ app/
│  ├─ layout.tsx            root: font, <AdminProvider>
│  ├─ globals.css           tailwind + ./theme.css + admin light/dark CSS variables + `dark` custom variant
│  ├─ theme.css             brand design tokens (@theme), same values as the storefront copy
│  ├─ login/page.tsx        /login – outside the panel shell
│  └─ (panel)/              everything behind login, wrapped in <Shell>
│     ├─ layout.tsx
│     ├─ page.tsx           /              dashboard
│     ├─ don-hang/          /don-hang, /don-hang/[code]   orders + detail (status flow, payment, notes, invoice)
│     ├─ san-pham/          products (CRUD, bulk status/delete)
│     ├─ danh-muc/          categories (2-level tree, visible/menu toggles)
│     ├─ kho-hang/          inventory (available = stock − held, purchase import, stocktake, stock card)
│     ├─ nha-cung-cap/      suppliers
│     ├─ tin-tuc/           news posts
│     ├─ khach-hang/        customers (aggregated from orders)
│     ├─ danh-gia/          review moderation + replies
│     ├─ cua-hang/          branches
│     ├─ khuyen-mai/        promo codes
│     ├─ nhan-vien/         staff + permission matrix
│     ├─ nhat-ky/           audit log
│     └─ ho-so/             my profile, theme toggle, (owner) reset demo data
├─ components/
│  ├─ Shell.tsx             sidebar NAV, top bar (search, notifications bell, role switcher, theme, logout), auth + page guard
│  ├─ ui.tsx                admin UI kit (see below)
│  └─ Logo.tsx
└─ lib/
   ├─ data.ts               types + constants (ROLES, TONE, SHIP_FLOW, PAY_STATUS, labels) + MOCK data
   ├─ store.tsx             <AdminProvider>/useAdmin(): auth, theme, audit, all collections, updateOrder; PAGE_PATH/pageOf
   ├─ api.ts                HTTP client for /admin/* (not wired yet)
   └─ format.ts             vnd(), discountPct(), slugify(), nowVN(), cx()
```

Path alias: `@/*` resolves to `admin/*`.

## Architecture

### State: mock data and localStorage

- All panel pages are **Client Components** (`"use client"`) that read and write through `useAdmin()`. There is no server data fetching yet.
- `lib/store.tsx` holds one `usePersisted` collection per entity, with keys prefixed `lbx-adm-`. Each has a `setX(fn)` setter, plus `user`, `theme` and `auditLog`. `ready` turns true after localStorage has loaded. `Shell` waits for it before redirecting to `/login`.
- **Business logic belongs in the store, not in pages.** `updateOrder(code, patch, msg)` is the reference: it applies the patch, appends a timeline log entry, deducts stock on the first move to "Đang giao"/"Đã giao hàng" (tracked by `stockOut`), restores stock on cancelling a shipped order, records stock moves, and writes the audit entry. Some pages still hold logic inline: imports and stocktakes in `kho-hang`, deletion fallbacks in `san-pham` and `nha-cung-cap`. When you touch them, move that logic into named store actions.
- **Every mutation must call `audit(action, target, detail)`** with Vietnamese strings that match the existing ones ("Cập nhật sản phẩm", "Sản phẩm", …), so `/nhat-ky` stays consistent. After integration the server writes the audit log, and these calls get removed (`API.md` §8.8).
- Customers, dashboard stats and notifications are **computed from orders and products in the browser** today. The backend will provide them through `/admin/customers`, `/admin/dashboard` and `/admin/notifications`.

### Roles and permissions

- `ROLES` in `lib/data.ts` maps each `Role` to its allowed `AdminPage[]`. `can(page)` checks the current user against it. `PAGE_PATH` / `pageOf(path)` in the store map page keys to routes.
- `Shell` filters `NAV` by `can()`, and blocks a page when the current route's page key isn't allowed.
- Action-level rules live inside pages, and the server must enforce them too (`API.md` §4):
  - warehouse can't confirm a new order
  - only owner, manager and sales can cancel orders and confirm or refund payments
  - sales can only view promos
  - only the owner can reset demo data
- **These checks are UI-only today.** When integrating, the server is authoritative. The UI should still hide or disable what the role can't do.
- **To add a page:** add the key to the `AdminPage` union and to the relevant roles in `ROLES` (`lib/data.ts`). Add its route to `PAGE_PATH` (`lib/store.tsx`) and a `[key, label, Icon]` entry to `NAV` (`components/Shell.tsx`). Create `app/(panel)/<slug>/page.tsx`. Add the permission row to `API.md` §4.

### Order and stock rules (must stay consistent with `API.md` §8)

- Shipping flow: Chờ xác nhận → Đang xử lý → Đang giao → Đã giao hàng. Pickup orders skip "Đang giao". "Đã hủy" is reachable from any non-final state.
- Moving to "Đang giao" requires a tracking number (`track`) and a carrier (GHN, GHTK, Viettel Post, J&T).
- Payment: "Chờ thanh toán" → "Đã thanh toán" (while not cancelled), and "Đã thanh toán" → "Hoàn tiền" only after cancellation.
- Inventory: `held` = quantities in "Chờ xác nhận" and "Đang xử lý" orders, and `available = stock − held`. An import ("Nhập mua", slip `PN…`) adds stock and updates `cost`. A stocktake ("Kiểm kho", slip `KK…`) sets stock to the counted value and records the difference.
- Deleting things that are referenced: a product with orders becomes "Ngừng bán", and a supplier with imports becomes "Ngừng hợp tác". A category with products or children can't be deleted.

### Integrating the backend (future work)

Follow `API.md` §9.2:
1. **Keep the `Admin` context interface stable.** Prefer adding named async actions (`saveProduct`, `importStock`, `setOrderStatus`, …) that call `request()` from `lib/api.ts` and then update local state. Pages must not call `fetch` directly.
2. Don't send whole collections to the server. Replace `setX(list => …)` writes with per-entity endpoints.
3. Map enum codes to the Vietnamese labels at the API boundary (the `*_FROM_API` tables and `invert()` in `lib/api.ts`) and convert ISO dates with `fromIso()`. This keeps `TONE`, `Badge` and the filters working unchanged.
4. Show `ApiError.message` (already Vietnamese). For `403 FORBIDDEN`, show the same "no permission" state `Shell` uses.
5. Replace `downloadCSV` for orders with `download("/admin/orders/export", …)`.
6. Remove the demo-only features: `loginAs` / role switcher (or switch to the owner-only impersonate endpoint), `reset()`, the shared `DEMO_PASSWORD`, and the mock seeds in `lib/data.ts` that are no longer used.
7. Auth guard: keep the client-side `Shell` redirect. Optionally add `proxy.ts` (Next 16 middleware) to redirect to `/login` when there is no refresh cookie.

## Coding conventions

- Panel pages start with `"use client"` and use `export default function XxxPage()`. Components use named exports, PascalCase file names, and live in `components/` when shared, or inline in the page file when they are page-specific.
- Use the UI kit in `components/ui.tsx` for consistency. Don't restyle each page by hand.

  | Component | Use |
  |---|---|
  | `PageHead` | `title`, `sub`, `right` actions, `back` link |
  | `Card` | `title`, `right`, `pad` |
  | `Btn` | `kind`: `primary` / `ghost` / `quiet` / `danger`; `icon`; `href` |
  | `Table<T>` | column defs `Col<T>` with `h`, `w`, `align`, `r(row)`; `onRow`; `minWidth`; `empty` |
  | `Tabs` | `[key, label, count?]` items |
  | `Modal` | `open`, `title`, `footer`, `width` |
  | `Field` + `inputCls` | form fields |
  | `Search` | search box |
  | `Badge` | status badge. The tone comes from `TONE[label]` automatically, or pass `tone` |
  | `Stat` | dashboard KPI |
  | `Thumb` | image placeholder |
  | `CheckBox` | row selection |
  | `downloadCSV` | CSV export with a BOM, so Excel opens it correctly |

- Icons come from `lucide-react` only.
- Use `vnd()` for money, `nowVN()` for timestamps in the `dd/mm/yyyy hh:mm` format, `slugify()` for slugs and `cx()` for class names, all from `lib/format.ts`.
- Domain types and constants come from `lib/data.ts`. Don't redeclare status unions in pages. Use `SHIP_FLOW`, `PAY_STATUS`, `ROLES`, `TONE`, `PAYMENT_LABEL` and `METHOD_LABEL`.
- Strict TypeScript. Avoid `any`. Form drafts keep numeric inputs as strings and convert them with `+value` on save, following the existing pattern.
- Route slugs, UI copy, status labels and audit strings are **Vietnamese**.
- No new dependencies without a clear need.

## UI/UX guidelines

**Keep the existing admin design exactly.** Refactors must not change visuals.

- **Light and dark themes.** The theme is set by `data-theme` on `<html>` (store `theme` / `toggleTheme`) and persisted in `lbx-adm-theme`. Always use the admin semantic variables so both themes work, never fixed grays or white:

  | Use | Classes |
  |---|---|
  | Backgrounds | `bg-a-bg` (page), `bg-a-surface` (cards), `bg-a-sunk` (insets), `bg-a-hover` |
  | Text | `text-a-ink`, `text-a-muted`, `text-a-link` |
  | Borders | `border-a-line` |
  | Status text | `text-t-ok`, `text-t-warn`, `text-t-bad`, `text-t-info`, `text-t-muted` |

  Use `dark:` (custom variant) only when a variable can't express the style.
- **Brand colors** come from `app/theme.css`. `bg-brand` is the primary action and notification count color, used sparingly. Don't introduce new hex colors. Add a token instead.
- **Layout.** Each page starts with `PageHead`, followed by content in `Card`s. Lists use `Table` with a `minWidth` and scroll horizontally on small screens. List pages put `Search` and `Tabs` or filters at the top of the card. The sidebar collapses to a menu button on mobile. Check every page at mobile width and at desktop width.
- **Statuses** always render as `Badge`, and the tone comes from `TONE`. When you add a new status label, add its tone to `TONE` (and the API enum mapping in `lib/api.ts`).
- **Destructive actions** (delete, cancel order, refund) always confirm through `Modal` with a `danger` button. Show the fallback ("đã có đơn → ngừng bán") in the confirmation text.
- **Feedback.** Show inline Vietnamese messages (saved, validation) next to the action. Avoid new `alert()` calls. Some old ones remain, so replace them with inline messages when you touch the code.
- **Role-aware UI.** Hide nav entries the role can't open, and hide or disable action buttons the role can't use. Never show a button that would fail with 403.
- **Accessibility.** Icon-only `Btn`s need a `title` (used as the tooltip and label). Modals must close with the close button. Tables stay keyboard reachable through `onRow` rows or links.

## Development rules

- Don't break existing flows. After a change, check the affected pages **under each relevant role**. At minimum:
  - owner sees everything
  - warehouse sees orders, products and inventory, and can't confirm new orders
  - sales sees promos as read-only
  - editor sees only news, stores and profile
- `npm run build` must pass before you finish.
- When adding or changing a mutation, put it in the store, write an audit entry, and keep side effects (stock, logs) in one place.
- When a feature needs new server data or a new action, **add or adjust the endpoint in `../API.md` first** (§7, the permission table in §4, and a row in §9.2), then implement it against mock data in the same shape.
- Keep `ROLES` here identical to the permission matrix in `API.md` §4.
- Keep `lib/data.ts` types aligned with the admin models in `API.md` §2. The storefront has its own trimmed copy, so a shared type change must be applied in both apps on purpose.

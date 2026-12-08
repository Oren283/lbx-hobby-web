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

Environment: copy `.env.example` to `.env.local`. `NEXT_PUBLIC_API_URL` is the backend base (default `http://localhost:4000/api/v1`). `NEXT_PUBLIC_STORE_URL` defaults to `http://localhost:3000`.

**The admin needs the backend running** (`../server`, MongoDB, `npm run seed` once). From the repo root, `npm run dev` starts all three. Login uses the seeded staff: `owner@`, `quanly@`, `banhang@`, `kho@` or `bientap@lbxhobby.vn`, password `admin123`. To test another role, the owner can pick "Xem với tư cách …" in the top bar. This is real impersonation through `POST /admin/auth/impersonate`: the session takes that staff member's permissions, a banner offers "Quay lại tài khoản …", and every action is audited as "Tên NV (qua Tên owner)". You can also log out and log in as that account.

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
│     ├─ danh-muc/          categories (tree up to 5 levels, add-child button, visible/menu toggles)
│     ├─ kho-hang/          inventory (available = stock − held, purchase import, stocktake, stock card)
│     ├─ nha-cung-cap/      suppliers
│     ├─ tin-tuc/           news posts
│     ├─ khach-hang/        customers (orders + registered accounts; tabs all / registered newest first / guests, refetched on open)
│     ├─ danh-gia/          review moderation + replies
│     ├─ cua-hang/          branches
│     ├─ khuyen-mai/        promo codes
│     ├─ nhan-vien/         staff + permission matrix
│     ├─ chatbot/           LBX Bot: overview (usage), conversations, knowledge base (documents + sync), settings (owner, manager)
│     ├─ nhat-ky/           audit log
│     └─ ho-so/             my profile, theme toggle, (owner) reset demo data
├─ components/
│  ├─ Shell.tsx             sidebar NAV, top bar (search, impersonation select for owner, reload, notifications bell, theme), impersonation banner, auth + page guard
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

### State: all data from the backend

- All panel pages are **Client Components** (`"use client"`) that read and write through `useAdmin()`. Pages never call `fetch`.
- **Everything comes from the backend** (`lib/remote.ts` → `lib/api.ts` → `/admin/*`): session (`login`, `logout`, restore on load via the `lbx_adm_rt` refresh cookie), profile (`updateProfile`, `myActivity`), orders, products, categories, inventory (`moves`, `importStock`, `stocktake`), suppliers, reviews, posts, stores, promos, staff and the audit log. Only the light/dark theme is kept in localStorage. `lib/data.ts` has types and constants only.
  - After login the store loads every collection the role may read (`NEEDS` in `lib/store.tsx`; reading others gives 403). Example: `sales` has no `products`, so its dashboard low-stock card is empty.
  - Mutations are named async actions (`setOrderStatus`, `saveProduct`, `deleteCategory`, …) returning `null` on success or the server's Vietnamese error message, which the page shows inline. After a mutation the store refetches what changed (an order status change also reloads products and stock moves).
  - `lib/remote.ts` is the only place that converts server shapes (English enum codes, ISO dates) to UI shapes (Vietnamese labels, `dd/mm/yyyy hh:mm`). Keep pages on the UI types in `lib/data.ts`.
  - The server owns business rules and writes the audit log; these pages do **not** call `audit()`.
  - A load failure shows a banner with "Thử lại" in `Shell`; a lost session (`UNAUTHENTICATED`, `ACCOUNT_DISABLED`) logs out.
- The chatbot page keeps its data local and goes through one generic action, `chatbotCall(api => api.xxx())` (typed `remote.chatbot`), which returns `{ error, data }` with the Vietnamese error. Use it only for page-local data such as that; collections shared across pages stay named store actions.
- **Adding a mutation**: add the endpoint (API.md first), a call in `lib/remote.ts` that converts to the UI type, a named action in `lib/store.tsx` returning `Result`, then call it from the page. The server writes the audit entry; use the Vietnamese action/target strings already used for that page so `/nhat-ky` filters keep working.
- **Derived data comes from the server too.** The dashboard (`/admin/dashboard`, refetched when the page opens) has real 14-day revenue, low stock and top products. The bell (`/admin/notifications`, filtered by role) polls every 60s. Customers come from `/admin/customers`, with the detail fetched on open. All three are refetched after every successful mutation (`DERIVED` in `lib/store.tsx`). Invoices are server HTML (`printInvoice` opens the print window before awaiting, so popup blockers allow it).
- Callbacks that pages call from `useEffect` (`refreshDashboard`, `refreshAuditLog`, `refreshMyActivity`) must be `useCallback`s defined outside the context `useMemo`. Otherwise they change identity on every state update and the effect loops.

### Roles and permissions

- `ROLES` in `lib/data.ts` maps each `Role` to its allowed `AdminPage[]`. `can(page)` checks the current user against it. `PAGE_PATH` / `pageOf(path)` in the store map page keys to routes.
- `Shell` filters `NAV` by `can()`, and blocks a page when the current route's page key isn't allowed.
- Action-level rules live inside pages, and the server must enforce them too (`API.md` §4):
  - warehouse can't confirm a new order
  - only owner, manager and sales can cancel orders and confirm or refund payments
  - sales can only view promos
  - only the owner can impersonate; impersonating can't change the target's password
- **The server is authoritative** (every endpoint checks `requirePage` / `requireRole`). The UI still hides or disables what the role can't do.
- **To add a page:** add the key to the `AdminPage` union and to the relevant roles in `ROLES` (`lib/data.ts`). Add its route to `PAGE_PATH` (`lib/store.tsx`) and a `[key, label, Icon]` entry to `NAV` (`components/Shell.tsx`). Create `app/(panel)/<slug>/page.tsx`. Add the permission row to `API.md` §4.

### Order and stock rules (must stay consistent with `API.md` §8)

- Shipping flow: Chờ xác nhận → Đang xử lý → Đang giao → Đã giao hàng. Pickup orders skip "Đang giao". "Đã hủy" is reachable from any non-final state.
- Moving to "Đang giao" requires a tracking number (`track`) and a carrier (GHN, GHTK, Viettel Post, J&T).
- Payment: "Chờ thanh toán" → "Đã thanh toán" (while not cancelled), and "Đã thanh toán" → "Hoàn tiền" only after cancellation. A SePay transfer with the right code and amount sets "Đã thanh toán" itself (webhook or reconciliation) and records `order.transfer` (shown in the "Thanh toán" card). Unmatched transfers show in the bell and in the **Giao dịch** page (`/giao-dich`, page key `payments`, API.md §7.4b). VietQR orders unpaid after 30 minutes are cancelled by a server job. Full guide: `../docs/THANH-TOAN.md`.
- Inventory: `held` = quantities in "Chờ xác nhận" and "Đang xử lý" orders, and `available = stock − held`. An import ("Nhập mua", slip `PN…`) adds stock and updates `cost`. A stocktake ("Kiểm kho", slip `KK…`) sets stock to the counted value and records the difference.
- Deleting things that are referenced: a product with orders becomes "Ngừng bán", and a supplier with imports becomes "Ngừng hợp tác". A category with products or children can't be deleted.

### Talking to the backend

- Pages never call `fetch`. Pages → named actions in `lib/store.tsx` → `lib/remote.ts` (API shape ↔ UI shape) → `lib/api.ts` (`request`, `requestText`, `download`, with one shared token refresh).
- Map enum codes to Vietnamese labels only in `lib/remote.ts` (the `*_FROM_API` tables and `invert()` in `lib/api.ts`), and convert ISO dates with `fromIso()`. This keeps `TONE`, `Badge` and the filters working unchanged.
- Show `ApiError.message` inline (it is already Vietnamese). Never send whole collections to the server. Use the per-entity endpoints.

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
  | `Thumb` | square image (`src`, `alt`), or the placeholder when there is none |
  | `ImagePicker` (`components/ImagePicker.tsx`) | single image upload/replace/remove (category image); multi-image product editing is `ImageEditor` in `san-pham/page.tsx` |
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

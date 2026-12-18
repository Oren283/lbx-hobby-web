# LBX HOBBY API Specification (v1)

This is the contract between the two frontends (`client/` storefront, `admin/` back office) and the **Node.js + MongoDB backend**, which is not implemented yet. Both frontends talk to the **same** backend.

- Status: **draft, frontends are not wired yet.** Both apps still run on mock data and localStorage (`*/lib/store.tsx`). Each has a ready-made HTTP client in `*/lib/api.ts`.
- Frontend rule: when integrating, replace store actions with calls to these endpoints **without changing the store context interface** (`Shop` in client, `Admin` in admin), so pages and components stay untouched.
- Backend rule: the server is the source of truth for prices, stock, totals, promo validity, permissions and audit logging. Never trust values computed by the browser.

---

## Contents

1. [Conventions](#1-conventions)
2. [Data models](#2-data-models)
3. [Authentication](#3-authentication)
4. [Authorization (admin roles)](#4-authorization-admin-roles)
5. [Errors](#5-errors)
6. [Storefront endpoints](#6-storefront-endpoints-client)
7. [Admin endpoints](#7-admin-endpoints-admin)
8. [Business rules](#8-business-rules)
9. [Frontend integration map](#9-frontend-integration-map)
10. [MongoDB notes](#10-mongodb-notes)

---

## 1. Conventions

### 1.1 Base URL and versioning

```
{API_ORIGIN}/api/v1
```

| Environment | Value |
|---|---|
| Local backend | `http://localhost:4000/api/v1` |
| Production (example) | `https://api.lbxhobby.vn/api/v1` |

Both frontends read it from `NEXT_PUBLIC_API_URL`. Breaking changes go to `/api/v2`. Adding optional fields is not a breaking change.

Route groups:

| Prefix | Used by | Auth |
|---|---|---|
| `/auth/*`, `/me/*` | client | customer JWT |
| everything else without `/admin` (`/products`, `/orders`, …) | client | public, optional customer JWT |
| `/admin/*` | admin | staff JWT + role permission |
| `/webhooks/*` | payment provider (server-to-server) | signature (VietQR HMAC header, VNPay `vnp_SecureHash`) |

### 1.2 Format

- JSON only (`Content-Type: application/json; charset=utf-8`), UTF-8. Vietnamese text is stored as-is.
- Field names use **camelCase**.
- **Money** is an integer number of VND, with no decimals (`8091000` = 8.091.000₫).
- **Dates** are ISO 8601 UTC strings (`"2026-11-23T03:42:00.000Z"`). The frontends display them as `dd/mm/yyyy hh:mm` in `Asia/Ho_Chi_Minh` (`fromIso()` in `lib/api.ts`). Date-only fields such as a promo's `expiresAt` are also ISO. The server treats a promo as valid until 23:59:59 Vietnam time on that day.
- **IDs**: MongoDB `_id` is exposed as `id` (a string ObjectId). `_id` and `__v` are never returned.
- **Natural keys** are used in URLs where the UI already uses them, and they are unique:

| Resource | URL key |
|---|---|
| Product | `sku` (admin), `slug` (storefront) |
| Order | `code` (e.g. `WEB13531`) |
| Post | `slug` |
| Promo | `code` |
| Category | `slug` (storefront), `id` (admin) |
| Others | `id` |

### 1.3 Response envelope

Single resource:
```json
{ "data": { ... } }
```

List:
```json
{
  "data": [ ... ],
  "meta": { "page": 1, "limit": 20, "total": 134, "totalPages": 7 }
}
```

`204 No Content` has no body.

### 1.4 Pagination, sorting, filtering

| Query | Default | Notes |
|---|---|---|
| `page` | `1` | 1-based |
| `limit` | `20` | max `100`. Admin tables may send `limit=100` and page from there |
| `sort` | per endpoint | field name, `-field` for descending, e.g. `sort=-createdAt` |
| `q` | — | case-insensitive and **accent-insensitive** text search. Fields searched are listed per endpoint |
| list filters | — | comma-separated for multiple values: `status=PENDING,PROCESSING` |

### 1.5 Enum values

The API uses **English uppercase codes**, and the UI shows Vietnamese labels. The mapping tables live in `*/lib/api.ts` (`SHIP_FROM_API`, …).

| Enum | API value → UI label |
|---|---|
| `ShipStatus` | `PENDING` Chờ xác nhận · `PROCESSING` Đang xử lý · `SHIPPING` Đang giao · `DELIVERED` Đã giao hàng · `CANCELLED` Đã hủy |
| `PayStatus` | `UNPAID` Chờ thanh toán · `DEPOSITED` Đã đặt cọc (§8.17) · `PAID` Đã thanh toán · `REFUNDED` Hoàn tiền |
| `PaymentMethod` | `VIETQR` Thanh toán qua Techcombank VietQR Pro · `VNPAY` Thanh toán qua VNPay · `COD` Thanh toán khi nhận hàng (COD) |
| `DeliveryMethod` | `SHIP` Ship tận nơi · `PICKUP` Nhận tại cửa hàng |
| `ProductStatus` | `ACTIVE` Đang bán · `HIDDEN` Ẩn · `DISCONTINUED` Ngừng bán |
| `ReviewStatus` | `APPROVED` Đang hiện · `HIDDEN` Ẩn |
| `PostStatus` | `PUBLISHED` Đã đăng · `DRAFT` Nháp · `SCHEDULED` Lên lịch |
| `PromoType` | `PERCENT` · `AMOUNT` · `FREESHIP` |
| `PromoStatus` | `ACTIVE` Hoạt động · `PAUSED` Tạm dừng · `EXPIRED` Hết hạn |
| `StoreStatus` | `OPEN` Mở cửa · `CLOSED` Đóng cửa |
| `SupplierStatus` | `ACTIVE` Đang hợp tác · `INACTIVE` Ngừng hợp tác |
| `StockDir` | `IN` · `OUT` · `ADJ` |
| `StockMoveType` | `PURCHASE` Nhập mua · `SALE` Xuất bán · `RETURN` Khách trả hàng · `STOCKTAKE` Kiểm kho · `TRANSFER` Chuyển kho · `ISSUE` Xuất khác |
| `PaymentTxStatus` | `PENDING` Chờ thanh toán · `SUCCESS` Thành công · `FAILED` Thất bại · `EXPIRED` Hết hạn (§8.19) |
| `PaymentTxKind` | `FULL` Thanh toán đủ · `DEPOSIT` Tiền cọc · `REMAINDER` Phần còn lại · `REFUND` Hoàn tiền |
| `PaymentTxMethod` | the three `PaymentMethod` codes plus `CASH` Tiền mặt · `BANK` Chuyển khoản (staff-recorded) |
| `PreorderStatus` | `OPEN` Đang nhận cọc · `CLOSED` Chờ phát hành · `RELEASED` Đã phát hành · `ARRIVED` Hàng đã về · `COMPLETED` Hoàn tất · `CANCELLED` Đã hủy (§8.20) |
| `Role` | `owner` Chủ shop · `manager` Quản lý · `sales` Nhân viên bán hàng · `warehouse` Kho / giao hàng · `editor` Biên tập tin tức |

### 1.6 CORS and cookies

- Allowed origins come from an env list, e.g. `CORS_ORIGINS=http://localhost:3000,http://localhost:3001,https://shop.lbxhobby.vn,https://admin.lbxhobby.vn`. Set `credentials: true`.
- Refresh-token cookies are `HttpOnly; Secure; SameSite=Lax`. In production, put the API on a subdomain of the same site (`api.lbxhobby.vn`) so cookies are first-party. Locally, `localhost` ports count as the same site.

### 1.7 Rate limiting

Apply per-IP limits to `POST /auth/login`, `/auth/register`, `/auth/google`, `/auth/forgot-password`, `/auth/verify-reset-code`, `/auth/reset-password`, `/admin/auth/login`, `POST /orders`, `POST /checkout/quote` and `POST /products/:slug/reviews`. Over the limit, return `429 RATE_LIMITED` with a `Retry-After` header.

---

## 2. Data models

Each model shows its MongoDB collection and the JSON shape the API returns. Fields marked *(admin)* are **never** sent to `/` storefront endpoints.

### 2.1 Product: `products`

```ts
{
  id: string;
  sku: string;              // unique, uppercase, e.g. "MB0355"
  slug: string;             // unique, slugify(name).slice(0,80) + "-" + sku.toLowerCase()
  name: string;
  brand: string;
  category: string;         // slug of a category (usually a leaf), or "" = no category (the storefront shows "Danh mục chưa xác định")
  price: number;            // VND
  oldPrice?: number;        // strike-through price, > price
  flash?: { startsAt: string; endsAt: string; price: number; oldPrice?: number }; // public, only while a flash sale runs (§8.16)
  flashSale?: boolean; flashPrice?: number; flashStartsAt?: string; flashEndsAt?: string; // admin only
  images: string[];         // absolute URLs; [] → UI shows placeholder
  description?: string;     // HTML or markdown
  features: string[];       // "Thông tin sản phẩm" bullets on the product page, up to 100 × 1000 chars
  specs: { label: string; value: string }[]; // extra rows of the "Đặc điểm" box (e.g. Chiều cao, Chất liệu, Phụ kiện), up to 100; label ≤ 100, value ≤ 1000 chars. Thương hiệu, Mã sản phẩm and Tình trạng are added by the UI from the product itself
  isNew: boolean;           // "Hàng mới về"
  featured: boolean;        // home page carousel
  isPreorder: boolean;      // "[ HÀNG ORDER ]" (today derived from the name; store it explicitly)
  deposit?: number;         // pre-order deposit per unit, < price; public only when it applies (§8.17)
  releaseDate?: string;     // "YYYY-MM" expected release month of a pre-order
  status: ProductStatus;
  sold: number;
  available: number;        // storefront: sellable qty = stock − held (see §8.3)
  ratingAvg: number;        // approved reviews only
  ratingCount: number;
  createdAt: string; updatedAt: string;

  // (admin) only
  cost: number;             // last purchase unit cost (moving value used in inventory)
  stock: number;            // physical stock on hand
  minStock: number;         // low-stock threshold (default 3)
  held?: number;            // returned by inventory endpoints
}
```

### 2.2 Category: `categories`

```ts
{ id: string; slug: string; name: string; parent?: string /* category id */; image?: string /* absolute URL, from POST /admin/uploads */; description?: string /* plain text, up to 5000 chars; shown at the top of the category page; `**bold**` and line breaks are rendered */; visible: boolean; showInMenu: boolean; showOnHome: boolean /* product block on the home page, independent of showInMenu (§8.18) */; sortOrder: number; productCount?: number /* admin list */ }
```
Categories form a tree of up to 5 levels (`parent` absent = root). The storefront only receives `visible: true` categories, and a category is effectively hidden when any ancestor is hidden (its products leave the storefront too).

### 2.3 Order: `orders`

```ts
{
  id: string;
  code: string;             // unique, "WEB" + sequential number (see §8.6)
  createdAt: string;        // UI "date"
  customer: { name: string; phone: string; email: string; customerId?: string };
  method: "SHIP" | "PICKUP";
  address: string;          // full text address when SHIP, "" when PICKUP
  province: string;         // when SHIP, used for shipping fee
  storeId?: string;         // when PICKUP
  payment: "VIETQR" | "VNPAY" | "COD";
  paid: PayStatus;
  ship: ShipStatus;
  carrier?: string;         // "GHN" | "GHTK" | "Viettel Post" | "J&T"
  track: string;            // tracking number, required when moving to SHIPPING
  note: string;             // customer note
  promoCode?: string;
  items: { sku: string; name: string; price: number; qty: number; deposit?: number; preorderId?: string /* (admin) pre-order campaign of a deposit line, §8.20 */ }[];   // name/price/deposit are snapshots
  subtotal: number;
  discount: number;
  fee: number;              // shipping fee
  total: number;            // max(0, subtotal − discount) + fee
  depositDue?: number;      // only for orders with pre-order lines: amount payable up front (§8.17)
  remaining: number;        // still owed by the customer: UNPAID → total, DEPOSITED → total − depositDue, otherwise 0 (0 when CANCELLED) (§8.24)
  deliveredAt?: string;     // set when the order enters DELIVERED; starts the return window (§8.23)
  stockOut: boolean;        // (admin) stock already deducted for this order
  log: { t: string; msg: string; by: string }[];  // timeline, append-only
  cancelReason?: string;
}
```
The storefront receives the same shape without `stockOut`. `log` entries authored by staff show only the staff member's display name.

### 2.4 Customer: `customers`

```ts
{ id: string; name: string; email: string /* unique, lowercase */; phone?: string; createdAt: string;
  wishlist: string[] /* skus */;
  // (admin) aggregated
  orders?: number; spent?: number /* non-cancelled totals */; lastOrderAt?: string; tier?: "VIP" | "Thân thiết" | "Mới" }
```
`passwordHash` (bcrypt or argon2) and `googleUid` (Firebase uid, unique sparse) are stored but never returned. Accounts created through Google sign-in (§6.1) have no `passwordHash` until the customer sets one. Guests who check out without an account appear in admin customer lists, grouped by phone (§7.9).

### 2.5 Review: `reviews`

```ts
{ id: string; sku: string; productName?: string /* admin */; user: string /* display name */; email: string; customerId?: string;
  star: 1|2|3|4|5; text: string; createdAt: string; status: ReviewStatus; reply: string;
  verified: boolean /* written by a customer who bought and received the product (§8.25) */; orderCode?: string /* (admin) the delivered order that made it eligible */ }
```
Reviews created before §8.25 (seed data, old guest reviews) read `verified: false`.

### 2.6 Promo: `promos`

```ts
{ id: string; code: string /* unique, uppercase */; type: "PERCENT"|"AMOUNT"|"FREESHIP"; value: number /* % or VND, 0 for FREESHIP */;
  minOrder: number; used: number; limit: number /* 0 = unlimited */; expiresAt: string; status: PromoStatus;
  showOnSite: boolean /* default true; false = private code, not listed by GET /promos */ }
```

### 2.7 Post (news): `posts`

```ts
{ id: string; slug: string; title: string; excerpt: string; body: string[] /* blocks, see below */; cover?: string /* absolute URL from POST /admin/uploads, "" removes it */;
  status: PostStatus; publishAt: string /* UI "date"; SCHEDULED posts go live at this time */; author: string }
```

`body` blocks are plain text with a small markup, rendered by the storefront (never as HTML). Per line: `## Heading`, `### Sub-heading` (both listed in the article's table of contents), `- list item`, `![caption](url)` (image), `---` (divider); any other line is paragraph text. Inline: `**bold**`, `[text](url)`. Only `http(s)` and site-relative URLs are used.

### 2.8 Store (branch): `stores`

```ts
{ id: string; name: string; province: string; address: string; phone: string; mapQuery: string; status: StoreStatus }
```

### 2.9 Supplier: `suppliers` *(admin only)*

```ts
{ id: string; code: string /* unique, "NCC001" */; name: string; contact: string; phone: string; email: string; address: string; status: SupplierStatus }
```

### 2.10 Stock move: `stock_moves` *(admin only, append-only)*

```ts
{ id: string; slip: string /* PN0012 import, XK3528 sale out, TH… return, KK0004 stocktake */; createdAt: string;
  dir: "IN"|"OUT"|"ADJ"; type: StockMoveType; sku: string; qty: number /* signed: + in, − out */; unitCost: number;
  note: string /* supplier code, order code or free text */; by: string; supplierId?: string; orderCode?: string;
  storeId?: string /* branch the move happened at (§8.21); legacy moves get the default branch */ }
```
Slip prefixes also include `CK` (transfer between branches) and `XH` (other export, e.g. damaged or gift).

### 2.11 Staff: `staff` *(admin only)*

```ts
{ id: string; name: string; email: string /* unique */; phone: string; role: Role; active: boolean; createdAt: string; lastLoginAt?: string }
```

### 2.12 Audit log: `audit_logs` *(admin only, append-only, written by the server)*

```ts
{ id: string; t: string; by: string /* staff name */; staffId?: string; action: string /* "Hủy đơn", "Nhập kho", … */;
  target: string /* "Đơn hàng", "Sản phẩm", … */; detail: string; ip?: string }
```
The `action` and `target` strings are the Vietnamese ones the admin UI already writes (see each `audit(...)` call in `admin/app/(panel)/**`). Keep using them so `/nhat-ky` filters keep working.

### 2.13 Chat conversation: `chat_conversations` *(written by the server)*

`id` (uuid, unique), `turns`, `tokensIn`, `tokensOut` (Gemini usage summed over the conversation), `messages[]` (max 100: `role` user|assistant, `content`, `at`; assistant messages also `skus[]` (product cards shown), `tokensIn`, `tokensOut`, `ms`), `flagged` (number of turns refused as prompt injection; such assistant messages carry `flagged: true`), `createdAt`, `updatedAt` (TTL: deleted 90 days after `updatedAt`).

### 2.14 Chat settings: `chat_settings` *(single document, edited in the admin)*

`enabled` (true), `dailyPerIp` (100, 0 = unlimited), `dailyTokens` (1,000,000, 0 = unlimited), `minScore` (0.65, 0–1, cosine threshold for retrieved chunks), `topK` (5, 1–10), `maxOutputTokens` (2048, 256–8192), AI admin assistant (§7.16): `adminEnabled` (true), `adminDailyPerStaff` (200 questions per staff member per day, 0 = unlimited), `adminDailyTokens` (2,000,000, 0 = unlimited). Emergency kill switch (§8.14, owner only, never through `PUT /settings`): `killSwitch` (false), `killSwitchBy`, `killSwitchAt`, `killSwitchReason`. Missing values fall back to these defaults (`minScore` / `topK` to `RAG_MIN_SCORE` / `RAG_TOP_K`). Cached 15 s in the server, except `killSwitch`, which is read from the database on every question.

### 2.15 Chat usage: `chat_usage` *(one document per day, written by the server)*

`day` (`YYYY-MM-DD`, Vietnam time, unique), `requests` (answered), `tokensIn`, `tokensOut`, `flagged` (blocked as injection or leaked prompt), `blocked` (refused by quota or switched off), `failures` (Gemini failures). Admin assistant, counted apart: `adminRequests`, `adminTokensIn`, `adminTokensOut`, `adminFlagged`, `adminBlocked`.

### 2.16 Knowledge document: `knowledge_docs` *(admin-written text for the bot)*

`{ id, title, body, enabled, createdAt, updatedAt }`. Chunked and embedded into `knowledge_chunks` under the key `custom:{id}` by the sync (§7.17); disabled or deleted documents are removed from the vectors.

### 2.17 Payment transaction: `payment_transactions` *(admin only, written by the server)*

```ts
{ id: string; code: string /* unique, "GD000001" */; orderCode: string;
  kind: PaymentTxKind; method: PaymentTxMethod;
  source: "CHECKOUT" | "WEBHOOK" | "IPN" | "RETURN" | "MANUAL" | "MIGRATION";
  ref?: string /* provider reference, e.g. vnp_TxnRef */; bankRef?: string /* bank / gateway transaction id (mã giao dịch ngân hàng) */;
  amountDue: number /* what this attempt asks for */; amountReceived: number /* what actually arrived (0 while pending) */;
  status: PaymentTxStatus /* stored */; effectiveStatus: PaymentTxStatus /* PENDING past expiresAt reads EXPIRED (§8.19) */;
  expiresAt?: string; paidAt?: string; reason?: string /* why it failed / expired */; note: string;
  reconciled: boolean; reconciledAt?: string; reconciledBy?: string; reconcileNote?: string;
  by: string /* staff name, "Webhook", "VNPay", "Hệ thống" */; createdAt: string; updatedAt: string }
```

### 2.18 Payment webhook log: `payment_webhook_logs` *(admin only, append-only, written by the server)*

Every call that reaches `POST /webhooks/vietqr`, `GET /webhooks/vnpay/ipn`, or `GET /orders/vnpay-return`, including rejected ones:
```ts
{ id: string; provider: "vietqr" | "vnpay"; channel: "WEBHOOK" | "IPN" | "RETURN";
  transactionId?: string; orderCode?: string; amount?: number; signatureOk: boolean;
  result: "PAID" | "IGNORED" | "DUPLICATE" | "INVALID" | "FAILED" | "NOT_FOUND" | "MISMATCH" | "ERROR";
  message: string; payload: object /* request body / query, vnp_SecureHash removed */; ip?: string; createdAt: string }
```
Kept 365 days (TTL index).

### 2.19 Pre-order campaign: `preorder_campaigns` *(admin only)*

```ts
{ id: string; code: string /* unique, "DT0001" */; sku: string; productName: string; image?: string; price: number /* current product price */;
  status: PreorderStatus; slots: number /* 0 = unlimited */; deposit: number /* per unit, < price */;
  expectedAt: string /* expected arrival date, YYYY-MM-DD */;
  cancelPolicy: { refundPercent: number /* 0–100 of the deposit received, refunded when a deposit is cancelled before delivery */; note: string };
  note: string; openedAt: string; closedAt?: string; releasedAt?: string; arrivedAt?: string; notifiedAt?: string; completedAt?: string;
  createdBy: string; createdAt: string; updatedAt: string;
  // computed on read
  reserved: number /* Σ qty of linked orders not cancelled */; remainingSlots: number | null /* null when slots = 0 */;
  orderCount: number; depositReceived: number /* Σ received on linked orders */; remainingDue: number /* Σ (total − received) of linked orders not cancelled */ }
```

### 2.20 Branch stock: `branch_stocks` *(admin only)*

`{ sku, storeId, qty }`, unique on `(sku, storeId)`. A missing row means 0. `product.stock` is kept equal to Σ `qty` over all branches (§8.21).

### 2.21 Stock transfer: `stock_transfers` *(admin only, append-only)*

```ts
{ id: string; slip: string /* "CK0001" */; fromStoreId: string; toStoreId: string; fromName: string; toName: string;
  lines: { sku: string; name: string; qty: number }[]; note: string; by: string; createdAt: string }
```

### 2.22 Chat tool log: `chat_tool_logs` *(written by the server, append-only)*

One row per LBX Bot tool execution (§6.8 Tool execution log):
```ts
{ id: string; conversationId: string; intent: string; tool: string /* registry group, e.g. "AttributeSearchTool" */;
  name: string /* function, e.g. "tim_theo_dac_diem" */; source: "router" | "model";
  args: object /* validated arguments, strings cut to 200 chars */; ok: boolean; error?: string; ms: number;
  count?: number /* items returned, when the result is a list */; createdAt: string }
```
Deleted 90 days after `createdAt` (TTL index). Arguments are passed through DLP (§8.14) before they are stored.

### 2.23 AI security event: `ai_security_events` *(written by the server, append-only)*

Security Audit Log of both AIs (LBX Bot and the admin assistant):
```ts
{ id: string; t: string; realm: "client" | "admin";
  type: "PROMPT_INJECTION" | "INDIRECT_INJECTION" | "TOOL_DENIED" | "TOOL_INVALID_ARGS" | "TOOL_LIMIT" | "AUTH_REVOKED"
      | "DLP_REDACTED" | "OUTPUT_BLOCKED" | "RATE_LIMITED" | "KILL_SWITCH" | "ANOMALY";
  severity: "low" | "medium" | "high" | "critical";
  actor: string /* "staff:<id>" | "customer:<id>" | "ip:<first 8 hex of sha256(ip)>" */; actorName?: string /* staff only */;
  role?: string; tool?: string; detail: string /* ≤ 300 chars, never message content, values or raw IPs */ }
```
Deleted 180 days after `t` (TTL index).

### 2.24 Admin assistant tool log: `assistant_tool_logs` *(written by the server, append-only)*

One row per tool the admin assistant ran or refused: `{ id, staffId, role, name, args /* DLP-masked, strings ≤ 100 chars */, ok, denied: null | "not_allowed" | "invalid_args" | "limit" | "revoked", error?, ms, count?, createdAt }`. Results and questions are never stored. TTL 90 days. The admin assistant keeps no conversation on the server: history lives only in the staff member's browser tab.

### 2.25 Product image vector: `product_image_vectors` *(written by the server)*

One row per image of an `ACTIVE` product, for visual search (§6.8): `{ sku, url, idx /* position in product.images */, model, hash /* sha256(model + url) */, vector: number[] /* L2-normalised */, updatedAt }`. Unique `(sku, url)`. Rebuilt in the background when a product's images, status or existence change, and on `POST /admin/chatbot/image-sync`. Customer images and their vectors are never written here.

### 2.26 Return request: `return_requests`

```ts
{ id: string;
  code: string;               // "DT" + 6 digits from counters (_id "DT")
  orderCode: string;
  customer: { name: string; phone: string; email: string };   // snapshot from the order
  items: { sku: string; name: string; price: number; qty: number }[];   // name/price copied from the order line
  reason: "DEFECT" | "WRONG_ITEM" | "MISSING_PARTS" | "DAMAGED_SHIPPING" | "CHANGED_MIND";
  resolution: "REFUND" | "EXCHANGE";
  note: string;               // customer's description, ≤ 1000 chars
  status: "REQUESTED" | "APPROVED" | "REJECTED" | "RECEIVED" | "COMPLETED";
  restocked: boolean;         // goods put back into stock on RECEIVED
  refundAmount: number;       // set on COMPLETED for REFUND, otherwise 0
  staffNote: string;          // last staff reply, shown to the customer
  log: { t: string; msg: string; by: string }[];   // append-only
  createdAt: string; updatedAt: string }
```
UI labels: `REQUESTED` "Chờ duyệt", `APPROVED` "Đã duyệt, chờ nhận hàng", `REJECTED` "Từ chối", `RECEIVED` "Đã nhận hàng trả", `COMPLETED` "Hoàn tất". Reasons: "Lỗi sản xuất / thiếu chi tiết khuôn" (`DEFECT`), "Giao sai sản phẩm" (`WRONG_ITEM`), "Thiếu phụ kiện, sách hướng dẫn" (`MISSING_PARTS`), "Hộp / sản phẩm hư hỏng khi vận chuyển" (`DAMAGED_SHIPPING`), "Đổi ý, sản phẩm còn nguyên seal" (`CHANGED_MIND`).

---

## 3. Authentication

There are two separate realms with different secrets, token audiences and cookies. A customer token never works on `/admin/*`, and a staff token never works on `/me/*`.

| | Customer (client) | Staff (admin) |
|---|---|---|
| Login | `POST /auth/login` | `POST /admin/auth/login` |
| Access token | JWT, `aud: "customer"`, 15 min | JWT, `aud: "staff"`, 15 min |
| Refresh token | cookie `lbx_rt`, path `/api/v1/auth`, 30 days | cookie `lbx_adm_rt`, path `/api/v1/admin/auth`, 12 h |
| Header | `Authorization: Bearer <accessToken>` | same |

Access token payload: `{ sub: id, aud, role? /* staff */, iat, exp }`.

Flow (implemented in `lib/api.ts`):
1. Login returns `{ accessToken, user }` and sets the refresh cookie.
2. The frontend keeps `accessToken` in memory and sends it as a Bearer token.
3. On `401 TOKEN_EXPIRED`, call `POST /…/auth/refresh` once (the cookie is sent automatically), then retry the request.
4. On page load, call refresh. Success restores the session, and failure means logged out. This replaces the `ready` flag that today waits for localStorage.
5. Refresh tokens are rotated on each refresh and stored hashed (`refresh_tokens` collection). Logout revokes them.

Passwords: at least 8 characters. Hash with bcrypt (cost 12) or argon2id. When a staff member is deactivated (`active: false`), all of their refresh tokens are revoked and later requests return `403 ACCOUNT_DISABLED`.

---

## 4. Authorization (admin roles)

Permissions are keyed by **admin page** (`AdminPage`). This matrix must match `ROLES` in `admin/lib/data.ts`:

| Page key | owner | manager | sales | warehouse | editor |
|---|:-:|:-:|:-:|:-:|:-:|
| `dashboard` | ✓ | ✓ | ✓ | | |
| `orders` | ✓ | ✓ | ✓ | ✓ | |
| `products` | ✓ | ✓ | | ✓ | |
| `categories` | ✓ | ✓ | | ✓ | |
| `inventory` | ✓ | ✓ | | ✓ | |
| `suppliers` | ✓ | ✓ | | ✓ | |
| `news` | ✓ | ✓ | | | ✓ |
| `customers` | ✓ | ✓ | ✓ | | |
| `reviews` | ✓ | ✓ | ✓ | | |
| `stores` | ✓ | ✓ | | | ✓ |
| `promos` | ✓ | ✓ | ✓ (read-only) | | |
| `staff` | ✓ | ✓ (lock only) | | | |
| `audit` | ✓ | ✓ | | | |
| `chatbot` | ✓ | ✓ | | | |
| `payments` | ✓ | ✓ | ✓ | | |
| `preorders` | ✓ | ✓ | ✓ | ✓ | |
| `branchStock` | ✓ | ✓ | | ✓ | |
| `profile` | ✓ | ✓ | ✓ | ✓ | ✓ |

Action-level rules that go beyond page access. These are already enforced in the UI and **must** also be enforced on the server:

| Action | Allowed roles |
|---|---|
| Confirm a new order (`PENDING → PROCESSING`) | owner, manager, sales (**not** warehouse) |
| Other shipping transitions | anyone with `orders` |
| Cancel an order | owner, manager, sales |
| Mark paid / refund | owner, manager, sales |
| Add or edit staff, reset a staff password | owner |
| Lock / unlock a staff account | owner; manager (only `sales`, `warehouse`, `editor`) |
| Create, update or delete promos | owner, manager (sales is read-only) |
| Reset demo data (`ho-so`) | owner (demo only, removed with the backend) |
| Record a payment, refund (`payments`) | owner, manager, sales |
| Reconcile transactions, read the reconciliation report | owner, manager |
| Open, edit, close / reopen, complete or cancel a pre-order campaign | owner, manager |
| Confirm a deposit, cancel a deposit, notify customers to pay the rest (`preorders`) | owner, manager, sales |
| Mark a pre-order released by the supplier, receive its goods into stock | owner, manager, warehouse |
| Approve or reject a return request, complete it (refund / send the exchange) | owner, manager, sales |
| Mark returned goods received (`RECEIVED`) | anyone with `orders` |

Backend implementation: use `requireStaff()` middleware, then `requirePage("orders")`, then optional `requireRole([...])`. A missing token gives `401 UNAUTHENTICATED`. A role without access gives `403 FORBIDDEN`. Each admin endpoint below lists its **Perm**.

Expose the matrix to the UI through `GET /admin/roles` so the admin app could drop its hard-coded copy later.

---

## 5. Errors

Every non-2xx response has this shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dữ liệu không hợp lệ.",
    "details": { "fields": { "email": "Email không hợp lệ.", "items[0].qty": "Số lượng phải ≥ 1." } }
  }
}
```

- `message` is in **Vietnamese** and safe to show directly in the UI. The frontends already show strings like "Email hoặc mật khẩu không đúng.".
- `details.fields` maps request paths to messages, so a form can show them inline.
- Never leak stack traces. Log them server-side together with a `requestId`, and also return that id in the `X-Request-Id` header.

| HTTP | code | When | Example message |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | body or query fails the schema (use zod/joi) | Dữ liệu không hợp lệ. |
| 400 | `BAD_REQUEST` | malformed JSON, invalid id | Yêu cầu không hợp lệ. |
| 401 | `UNAUTHENTICATED` | missing or invalid token | Vui lòng đăng nhập. |
| 401 | `TOKEN_EXPIRED` | access token expired, so refresh | Phiên đăng nhập đã hết hạn. |
| 401 | `INVALID_CREDENTIALS` | wrong email or password | Email hoặc mật khẩu không đúng. |
| 403 | `FORBIDDEN` | role not allowed | Bạn không có quyền thực hiện thao tác này. |
| 403 | `ACCOUNT_DISABLED` | staff `active: false` | Tài khoản đã bị khóa. |
| 404 | `NOT_FOUND` | resource missing or not visible | Không tìm thấy dữ liệu. |
| 409 | `CONFLICT` | unique key taken (sku, slug, code, email) | Mã SKU đã tồn tại. |
| 409 | `EMAIL_TAKEN` | register with an existing email | Email đã được đăng ký. |
| 409 | `INVALID_TRANSITION` | order status change not allowed | Không thể chuyển trạng thái đơn hàng. |
| 409 | `IN_USE` | deleting a category that still has products or children | Danh mục còn sản phẩm hoặc danh mục con, không thể xóa. |
| 409 | `VERSION_CONFLICT` | optimistic lock failed (`If-Match` / `version`) | Dữ liệu đã được người khác cập nhật, vui lòng tải lại. |
| 422 | `OUT_OF_STOCK` | qty > available. `details.items: [{sku, available}]` | Sản phẩm không đủ hàng. |
| 422 | `PRICE_CHANGED` | checkout price differs from the current price | Giá sản phẩm đã thay đổi. |
| 422 | `PROMO_NOT_FOUND` | | Mã giảm giá không tồn tại. |
| 422 | `PROMO_EXPIRED` | status ≠ ACTIVE or past `expiresAt` | Mã giảm giá đã hết hạn. |
| 422 | `PROMO_EXHAUSTED` | `limit` reached | Mã giảm giá đã hết lượt sử dụng. |
| 422 | `PROMO_MIN_ORDER` | subtotal < minOrder | Đơn hàng tối thiểu 500.000₫ để dùng mã này. |
| 422 | `TRACKING_REQUIRED` | moving to SHIPPING without `track` | Cần nhập mã vận đơn trước khi giao. |
| 422 | `ORDER_NOT_CANCELLABLE` | customer cancels after PENDING | Đơn hàng đã được xử lý, không thể hủy. |
| 422 | `RETURN_NOT_ALLOWED` | return request on an order that isn't `DELIVERED`, past the return window, or for more than was bought (§8.23) | Đơn hàng đã quá hạn đổi trả. |
| 403 | `REVIEW_NOT_ALLOWED` | review by a customer who has not received the product (§8.25) | Chỉ khách đã mua và nhận sản phẩm này mới được đánh giá. |
| 422 | `INSUFFICIENT_STOCK` | transfer or export more than a branch holds. `details.items: [{sku, available}]` | Chi nhánh không đủ hàng. |
| 429 | `RATE_LIMITED` | | Bạn thao tác quá nhanh, vui lòng thử lại sau. |
| 429 | `CHAT_QUOTA` | LBX Bot daily limit reached (per IP or shop token budget) | LBX Bot đã hết lượt hỏi hôm nay. Bạn quay lại ngày mai, hoặc gọi hotline / nhắn Zalo 0326186094 nhé. |
| 503 | `PAYMENT_UNAVAILABLE` | `payment: "VNPAY"` while `VNPAY_TMN_CODE` / `VNPAY_HASH_SECRET` are not set | Thanh toán VNPay đang tạm ngưng, vui lòng chọn phương thức khác. |
| 503 | `AI_UNAVAILABLE` | AI chat has no key or Gemini fails | Trợ lý AI đang bận, vui lòng thử lại sau. |
| 500 | `INTERNAL` | unexpected | Có lỗi xảy ra, vui lòng thử lại. |

---

## 6. Storefront endpoints (client)

`Auth: —` means public. `optional` means the endpoint behaves differently when a customer token is sent. `customer` means it requires a customer token.

### 6.1 Auth and account

#### `POST /auth/register`. Auth: —
```json
// request
{ "name": "Minh Cường", "email": "khach@lbxhobby.vn", "phone": "0364716708", "password": "12345678" }
// 201
{ "data": { "accessToken": "eyJ…", "user": { "id": "…", "name": "Minh Cường", "email": "khach@lbxhobby.vn", "phone": "0364716708" } } }
```
Validation: `name` 1–100 chars, valid `email` (lowercased), `phone` optional (VN format `^0\d{9,10}$`), `password` ≥ 8. Errors: `409 EMAIL_TAKEN`, `400 VALIDATION_ERROR`. Sets the `lbx_rt` cookie.

#### `POST /auth/login`. Auth: —
`{ "email", "password" }` → `200 { data: { accessToken, user } }` and sets the `lbx_rt` cookie. Errors: `401 INVALID_CREDENTIALS` (for an account created with Google that has no password yet, the message says to use Google).

#### `POST /auth/google`. Auth: —
`{ "idToken" }`, a Firebase Auth ID token from Google sign-in in the browser → `201` (new account) or `200` (existing) `{ data: { accessToken, user } }` and sets the `lbx_rt` cookie. The server verifies the token against Google's public keys (RS256, issuer `https://securetoken.google.com/<FIREBASE_PROJECT_ID>`, audience = project id, not expired), and requires `firebase.sign_in_provider = "google.com"` and `email_verified = true`. It finds the account by `googleUid`, then by email (linking Google to an existing password account and keeping its name and password), or creates one with the Google name and no password. Errors: `401 INVALID_CREDENTIALS`, `400 VALIDATION_ERROR`, `400 BAD_REQUEST` when `FIREBASE_PROJECT_ID` isn't set. Rate-limited like login.

#### `POST /auth/forgot-password`. Auth: —
`{ "email" }` → always `200 { data: { expiresInMinutes: 10, resendAfterSeconds: 60 } }`, whether or not the email has an account. If it does, emails a 6-digit code (§8.11). Errors: `400 VALIDATION_ERROR`, `500 INTERNAL` when the email can't be sent. Rate-limited like login.

#### `POST /auth/verify-reset-code`. Auth: —
`{ "email", "code" /* 6 digits */ }` → `200 { data: { resetToken, expiresInMinutes: 10 } }`. Checks the code without changing the password. The code can't be verified twice: on success it is replaced by a one-time `resetToken` (stored hashed, valid 10 minutes). Errors: `401 INVALID_CREDENTIALS` with `fields.code` (wrong, expired, already verified, or too many attempts), `400 VALIDATION_ERROR`. Rate-limited like login.

#### `POST /auth/reset-password`. Auth: —
`{ "email", "resetToken", "newPassword" /* ≥ 8 */ }` → `200 { data: { accessToken, user } }`, sets the `lbx_rt` cookie and revokes every other session of the account. The token is consumed. Errors: `401 INVALID_CREDENTIALS` (unknown, expired or used token: start over), `400 VALIDATION_ERROR` (the token stays valid). Rate-limited like login.

#### `POST /auth/refresh`. Auth: cookie `lbx_rt`
→ `200 { data: { accessToken, user } }` and rotates the cookie. Errors: `401 UNAUTHENTICATED`.

#### `POST /auth/logout`. Auth: cookie
→ `204`. Revokes the refresh token and clears the cookie.

#### `GET /me`. Auth: customer
→ `{ data: User & { hasPassword: boolean } }` where `User = { id, name, email, phone? }`. `hasPassword` is `false` for accounts created with Google that haven't set a password.

#### `PATCH /me`. Auth: customer
`{ "name"?, "phone"? }` → `{ data: User }`. The email can't be changed.

#### `PATCH /me/password`. Auth: customer
`{ "currentPassword", "newPassword" }` → `204`. `currentPassword` is ignored (may be empty) when the account has no password yet. Errors: `401 INVALID_CREDENTIALS`. Revokes the account's other sessions.

### 6.2 Catalog

#### `GET /categories`. Auth: —
Returns all `visible` categories whose ancestors are all `visible`, sorted by `sortOrder`, as a flat list. The UI builds the tree from `parent`.
```json
{ "data": [ { "id": "c1", "slug": "bandai-hobby", "name": "BANDAI HOBBY", "image": "https://res.cloudinary.com/…", "showInMenu": true, "showOnHome": true }, { "id": "c2", "slug": "hg", "name": "HG ( High Grade ) Bandai", "parent": "c1", "showInMenu": true, "showOnHome": false } ] }
```

#### `GET /products`. Auth: —
Lists only products with `status: ACTIVE` whose category is visible, or that have no category (`""`; they appear in `tat-ca`, `hang-moi-ve`, `hang-order` and search, never under a category slug).

| Query | Meaning |
|---|---|
| `category` | category slug, **includes child categories**. Special values: `tat-ca` (all), `hang-moi-ve` (all products; with the default `newest` sort the latest added come first), `hang-order` (`isPreorder`) |
| `q` | search in name, brand and sku |
| `brand` | comma list |
| `minPrice`, `maxPrice` | VND |
| `inStock` | `true` → `available > 0` |
| `featured`, `isNew` | `true` |
| `preorder` | `true` → only `isPreorder` products. Combines with a `category` slug, so the Hàng Order page can narrow pre-orders to one category (and its children) |
| `skus` | comma list. Used to refresh cart lines (max 100) |
| `sort` | `newest` (default) · `price_asc` · `price_desc` · `bestselling` (`-sold`) · `name` |
| `page`, `limit` | §1.4 |

Response: `Paged<ProductPublic>` plus filter facets for the category page sidebar:
```json
{
  "data": [ { "sku": "MB0355", "slug": "…-mb0355", "name": "…", "brand": "Bandai Spirits", "category": "metal-build",
              "price": 8091000, "oldPrice": 9300000, "images": [], "isNew": false, "featured": true, "isPreorder": true,
              "status": "ACTIVE", "sold": 4, "available": 12, "ratingAvg": 5, "ratingCount": 1 } ],
  "meta": { "page": 1, "limit": 20, "total": 9, "totalPages": 1,
            "facets": { "brands": [ { "name": "Bandai Spirits", "count": 5 } ], "price": { "min": 200000, "max": 15500000 } } }
}
```

#### `GET /products/:slug`. Auth: —
→ `{ data: ProductPublic & { description, categoryPath: [{slug,name}] } }`. Returns `404` if the product isn't ACTIVE. `categoryPath` is `[]` for a product without a category.

#### `GET /products/:slug/related`. Auth: —
`?limit=4` → `{ data: ProductPublic[] }` with products from the same parent category, excluding this one (`[]` for a product without a category).

#### `GET /products/:slug/similar-price`. Auth: —
`?limit=4` → products priced within ±60% of this one.

#### `GET /products/:slug/availability`. Auth: —
→ `{ data: { sku, available, stores: [{ storeId, name, available }] } }`. The second part covers the "Chi nhánh còn hàng" box. Until stock is tracked per store, `stores[].available` equals `available` for every `OPEN` store.

### 6.3 Reviews

#### `GET /products/:slug/reviews`. Auth: optional
→ `Paged<ReviewPublic>` with `APPROVED` reviews, newest first. `ReviewPublic` = `{ id, sku, user, star, text, status, reply, createdAt }`: this endpoint is public, so it **never** returns the reviewer's `email` or `customerId`. Also returns `meta.summary: { avg, count, byStar: {5: n, …} }`.

`ReviewPublic` also carries `verified` (the storefront shows "Đã mua hàng").

#### `GET /products/:slug/reviews/eligibility`. Auth: optional
Tells the product page whether to show the review form. → `{ data: { canReview: boolean, reason: "LOGIN" | "NOT_PURCHASED" | "ALREADY_REVIEWED" | null } }`. Rules: §8.25.

#### `POST /products/:slug/reviews`. Auth: customer
```json
{ "star": 5, "text": "Khớp chắc, nhựa đẹp." }
```
Only a logged-in customer who has received the product may review it, once per product (§8.25). The server takes the name and email from the account and records the delivered order as `orderCode`, with `verified: true`. → `201 { data: ReviewPublic }` with `status: "APPROVED"`: the review is public at once (no moderation step; staff can hide it) and counts towards the rating. Errors: `401 UNAUTHENTICATED` (guest), `403 REVIEW_NOT_ALLOWED` (no delivered order with this product), `409 CONFLICT` "Bạn đã đánh giá sản phẩm này." Validation: `star` is 1–5, `text` 1–2000 chars. A `name` field is ignored.

### 6.4 Content

| Method | Path | Notes |
|---|---|---|
| `GET` | `/posts` | `PUBLISHED`, plus `SCHEDULED` posts whose `publishAt ≤ now`. `?page&limit`. Sorted `-publishAt`. Omits `body` |
| `GET` | `/posts/:slug` | full post. `404` when not published |
| `GET` | `/stores` | all stores (UI shows the status). Sorted by `province`, then `name` |

### 6.5 Checkout

#### `GET /promos`. Auth: —
Codes a customer can pick: `ACTIVE`, not past `expiresAt`, uses left, `showOnSite`. Returns `{ code, type, value, minOrder, limited, expiresAt }[]` (never `used` / `limit`). Picking a code only remembers it in the browser (`lbx-promo`); checkout still validates it (§8.5).

The cart stays **in the browser** (localStorage `lbx-cart`, lines `{sku, qty}`). The server never stores carts. It validates them at quote and order time.

#### `POST /checkout/quote`. Auth: optional
Recalculates the totals the checkout page shows. Call it when items, delivery method, province or promo change.
```json
// request
{ "items": [ { "sku": "BDI2190", "qty": 1 } ], "method": "SHIP", "province": "TP Hồ Chí Minh", "promoCode": "BLACKFRIDAY" }
// 200
{ "data": {
    "items": [ { "sku": "BDI2190", "name": "…", "price": 1150000, "qty": 1, "available": 6, "lineTotal": 1150000 } ],
    "subtotal": 1150000,
    "promo": { "code": "BLACKFRIDAY", "type": "PERCENT", "discount": 230000, "freeShip": false },
    "discount": 230000, "shipFee": 29000, "fee": 29000, "total": 949000 } }
```
Carts with deposit pre-orders also get `items[].deposit` and `depositDue` (§8.17).
- If the promo is invalid, return the matching `422 PROMO_*` error. The UI shows the message under the code input.
- If any qty is more than `available`, return `422 OUT_OF_STOCK` with `details.items`.
- Rules: §8.4 (shipping fee), §8.5 (promo).

#### `POST /orders`. Auth: optional
Guest checkout is allowed. When a customer token is sent, the order is linked to that account via `customer.customerId`.
```json
{
  "items": [ { "sku": "BDI2190", "qty": 1, "price": 1150000 } ],
  "customer": { "name": "Hoàng Long", "phone": "0901234567", "email": "hoanglong@gmail.com" },
  "method": "SHIP",
  "province": "TP Hồ Chí Minh",
  "address": "45 Lê Văn Việt, TP Thủ Đức, TP Hồ Chí Minh",
  "storeId": null,
  "payment": "VIETQR",
  "promoCode": "BLACKFRIDAY",
  "note": "Gọi trước khi giao"
}
```
→ `201 { data: Order & { accessKey: string, paymentInfo?: { vietqr?: { bin, account, accountName, amount, addInfo, qrUrl }, vnpay?: { payUrl } } } }`

`paymentInfo` is a separate field because `Order.payment` is already the method code (`"VIETQR"`/`"COD"`). It is present while the order is `VIETQR`, `UNPAID` or `DEPOSITED`, and not `CANCELLED`, on this response and on every storefront order read (`GET /orders/:code`, `/me/orders/:code`, `POST /orders/lookup`), so the success page can redraw the QR after a reload. For a `DEPOSITED` order the QR asks for the remainder (`amount = remaining`, §8.24).

- `price` is the price the customer saw. If it differs from the current price, return `422 PRICE_CHANGED` with `details.items` so the UI can refresh the quote.
- Do everything in **one MongoDB transaction**: re-validate stock and promo, compute totals, allocate the order code, insert the order with `ship: PENDING`, `paid: UNPAID`, and log `"Đơn hàng được tạo từ website"` by `"Hệ thống"`, then increment `promo.used`. Stock is **not** deducted here. It becomes "held" (§8.3).
- `accessKey` is a random 32-char token stored hashed on the order. It lets guests open the success page and look the order up later.
- VietQR: `qrUrl = https://img.vietqr.io/image/{bin}-{account}-compact2.png?amount={total}&addInfo={code}&accountName=…`. The bank details come from server env, replacing the hard-coded `BANK` in `client/app/thanh-toan/page.tsx`.
- VNPay: `paymentInfo.vnpay.payUrl` is returned **only on this response** (a signed URL that expires after 15 minutes, see §8.15). The checkout sends the browser to it right away. Without VNPay config, `payment: "VNPAY"` returns `503 PAYMENT_UNAVAILABLE` before anything is created.
- Validation: `items` 1–50 lines and `qty` ≥ 1. `customer.name`, `phone` (VN) and `email` are required. `province` and `address` are required when `SHIP`, and `storeId` (an OPEN store) is required when `PICKUP`. `note` ≤ 500 chars.
- A `COD` order emails the customer and the shop as soon as it is created (§8.22).

#### `GET /orders/:code`. Auth: optional
Used by `/dat-hang-thanh-cong/[code]`. Requires **either** `?key=<accessKey>` (the order's access key, or a lookup key from `POST /orders/lookup`) **or** a customer token that owns the order. Otherwise returns `404`, never `403`, so order codes can't be enumerated. → `{ data: Order }`.

#### `POST /orders/lookup`. Auth: —
Order tracking for guests (menu "Kiểm tra đơn hàng", page `/tra-cuu-don-hang`). The customer types the order code and the phone number **or** email used at checkout.
```json
{ "code": "WEB13532", "contact": "0901234567" }
```
- Phone numbers are compared by digits only, with a leading `84` / `+84` read as `0`; emails case-insensitively.
- No match (unknown code or wrong contact) → `404 NOT_FOUND` "Không tìm thấy đơn hàng khớp với mã đơn và số điện thoại / email đã nhập." The same answer either way, so codes can't be enumerated.
- Rate limit: 10 requests per 15 minutes per IP (`429 RATE_LIMITED`).
- → `{ data: Order & { accessKey: string, paymentInfo? } }`. `accessKey` here is a **lookup key**: an HMAC-signed token (`lk.` prefix, bound to the order code, valid 24 h) that works wherever `?key=` does (`GET /orders/:code`, `POST /orders/:code/vnpay`, `/orders/:code/returns`). The browser keeps it in `lbx-order-keys`. The order's original access key is stored hashed and is never returned again.

#### `POST /orders/:code/vnpay`. Auth: optional
Same access rule as `GET /orders/:code` (`?key=` or owner token, otherwise `404`). Returns a fresh `{ data: { payUrl } }` so the customer can pay again after cancelling or timing out on VNPay, or pay the **rest of a deposit order** (§8.24). Allowed when the order is not `CANCELLED` and either `VNPAY` + `UNPAID` (charges `depositDue ?? total`) or `DEPOSITED` with any payment method (charges `remaining`). Otherwise `409 INVALID_TRANSITION`. `503 PAYMENT_UNAVAILABLE` without VNPay config.

#### `GET /orders/vnpay-return`. Auth: —
VNPay sends the browser back to `{VNPAY_RETURN_URL}/{code}?vnp_…` (the storefront success page). That page forwards the `vnp_*` query here unchanged. The server checks `vnp_SecureHash`, then records the result exactly like the IPN (§6.7, §8.15), because the IPN can't reach a local server.
→ `{ data: { code, paid: boolean, message } }`. `message` explains a failure in Vietnamese (from `vnp_ResponseCode`, e.g. `24` "Bạn đã hủy giao dịch."). Errors: `400 BAD_REQUEST` (bad signature), `404 NOT_FOUND` (no order for `vnp_TxnRef`).

### 6.6 My orders and wishlist

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| `GET` | `/me/orders` | customer | `?status=PENDING,…&page&limit`, sorted `-createdAt` | `Paged<Order>` |
| `GET` | `/me/orders/:code` | customer | | `Order` (`404` if not owner) |
| `POST` | `/me/orders/:code/cancel` | customer | `{ "reason": "Đổi ý" }` (1–200 chars) | `Order` |
| `GET` | `/me/wishlist` | customer | | `ProductPublic[]` |
| `PUT` | `/me/wishlist/:sku` | customer | | `204` (idempotent) |
| `DELETE` | `/me/wishlist/:sku` | customer | | `204` |

Cancel rules: only when `ship === PENDING`, otherwise `422 ORDER_NOT_CANCELLABLE`. The server sets `CANCELLED` and `cancelReason`, and appends a log entry `"Khách hủy đơn: {reason}"` by `"Khách hàng"`. If the order was already paid, it stays `PAID` until staff refund it.

Order ownership: an order belongs to a customer when `customer.customerId` matches, **or** when `customer.email` equals the account email (case-insensitive). The second rule lets orders placed as a guest show up after the customer registers.

Wishlist for guests: the UI keeps it in localStorage. After login, the client should `PUT` each local sku and then clear the local list.

### 6.7 Payment webhook (server-to-server)

#### `POST /webhooks/vietqr`
This is called by the bank or payment gateway, not by the frontends.
```json
// request (X-Signature: hex HMAC-SHA256 of the raw request body, key = env VIETQR_WEBHOOK_SECRET)
{ "transactionId": "FT26335123456", "amount": 949000, "addInfo": "WEB13532 chuyen khoan" }
```
Errors: `401 UNAUTHENTICATED` (missing or wrong signature, or no secret configured), `400 VALIDATION_ERROR`. Each `transactionId` is stored in `payment_events` (unique), so a repeated delivery returns `200 { ok: true }` without changing anything. The order code is the first `WEB\d+` match in `addInfo`.

Verify the HMAC signature header (`X-Signature`, secret in env), then match on `addInfo` = order code and the amount. If `amount ≥ depositDue ?? total` and the order is `UNPAID`, set it to `PAID` (`DEPOSITED` when `amount < total`, §8.17), append `"VietQR: nhận {amount}₫"` by `"Webhook"`, and write an audit entry. The endpoint must be idempotent on the provider's transaction id. Respond `200 { "ok": true }`. If the order is already `DEPOSITED` and `amount ≥ total − received`, it becomes `PAID` and the log reads `"VietQR: nhận {amount}₫ (phần còn lại)"` (§8.20). Every call, including ones rejected for a bad signature, a bad body, a duplicate or an unknown order, is written to the webhook history (§2.18), and a matched payment closes the order's `PENDING` transaction as `SUCCESS`, or records a `FAILED` one when the amount is short (§8.19).

#### `GET /webhooks/vnpay/ipn`
VNPay's IPN call (query `vnp_*`, signed with HMAC-SHA512 over the sorted, URL-encoded params, key = env `VNPAY_HASH_SECRET`). The reply is **not** wrapped in the usual envelope; VNPay expects `200 { "RspCode", "Message" }`:

| RspCode | When |
|---|---|
| `00` | recorded (paid, or a failed payment acknowledged) |
| `01` | no order for `vnp_TxnRef` |
| `02` | order already paid |
| `04` | `vnp_Amount / 100` ≠ the amount due (`depositDue ?? total` while `UNPAID`, `remaining` while `DEPOSITED`), or an `UNPAID` order is not `VNPAY` |
| `97` | bad signature |
| `99` | unexpected error |

On success the order becomes `PAID` (`DEPOSITED` for a deposit, §8.17), the log gets `"VNPay: nhận {amount}₫ · GD {vnp_TransactionNo} · {vnp_BankCode}"` (with ` (phần còn lại)` after the amount when it pays off a `DEPOSITED` order) by `"VNPay"`, and an audit entry is written by `"VNPay"`. Register `{server}/api/v1/webhooks/vnpay/ipn` as the IPN URL in the VNPay merchant portal. IPN and return calls are also written to the webhook history; a failed payment records a `FAILED` transaction (§8.19).

### 6.7b Returns and exchanges

Both endpoints use the access rule of `GET /orders/:code` (`?key=` with the access key or a lookup key, or the owner's token; otherwise `404`). Rules: §8.23.

#### `GET /orders/:code/returns`. Auth: optional
→ `{ data: { eligible: boolean, reason: string | null /* Vietnamese, why not */, deadline: string | null /* ISO, end of the return window */, returnable: { sku, name, price, qty /* still returnable */ }[], items: ReturnRequest[] /* newest first, without log */ } }`

#### `POST /orders/:code/returns`. Auth: optional
```json
{ "items": [ { "sku": "BDI2190", "qty": 1 } ], "reason": "DEFECT", "resolution": "EXCHANGE", "note": "Gãy chân khớp gối khi lắp" }
```
→ `201 { data: ReturnRequest }`. The order log gets `Khách yêu cầu đổi trả {code}` by `"Khách hàng"`. Errors: `422 RETURN_NOT_ALLOWED` (not delivered, window closed, qty above what can still be returned; `details.items: [{ sku, available }]` for qty), `409 CONFLICT` "Đơn hàng đang có yêu cầu đổi trả chưa xử lý xong." Validation: `items` 1–50 lines with `qty ≥ 1`, `note` ≤ 1000 chars, `reason` / `resolution` from §2.26. Rate limited like other writes.

### 6.8 AI chat (LBX Bot)

#### `POST /chat`. Auth: optional
```json
{ "messages": [ { "role": "user", "content": "Gợi ý Gundam dưới 1 triệu" } ], "conversationId": "3f1c…(optional uuid)" }
```
`role` is `user` or `assistant`. An `assistant` message may carry `skus` (up to 6): the product cards shown under it (`detail` first, then `products`). The server looks them up (active products only, names from the database, never from the client) and appends `[Thẻ sản phẩm đã hiện cho khách: <name> (SKU <sku>, <price>₫); …]` to that message, and adds the names of the latest ones to the retrieval query, so a follow-up such as "tư vấn sản phẩm này" resolves to that product and calls `chi_tiet_san_pham`. The model is told never to repeat that line, and the server strips it from the reply. 1–12 messages, each up to 8000 characters, and the last one from `user`. The client still sends the context it wants the model to see; the server never reads stored history back into the prompt.
**Image search (visual product search).** The body may carry `image: { mimeType: "image/jpeg" | "image/png" | "image/webp", data: base64 }` (at most 900,000 base64 characters; the storefront resizes to 768 px first). It belongs to the last user message, which still needs `content`. The image is **never stored** (neither the file nor its vector): the conversation log only prefixes the question with `[Ảnh]`. Image questions also count against `VISUAL_DAILY_PER_IP` (30/day, `429 CHAT_QUOTA`). The backend runs the pipeline itself, before the model answers:
1. **Preprocessing** (sharp): decode with a pixel limit (≤ 40 MP, else `400`), EXIF rotation, flatten on white, trim plain borders, resize; two views (whole image, centre crop 80 %).
2. **Embedding**: a local open-source image model (`VISUAL_MODEL`, default SigLIP base 224 via Transformers.js/ONNX, in a worker thread; files cached in `server/models/`), no API cost.
3. **Vector search** over `product_image_vectors` (§2.25): every image of every `ACTIVE` product, Atlas `$vectorSearch` (index `product_image_vector`) with an in-Node cosine fallback; top 40 images grouped per SKU (best image, mean of the best two) → top 5 candidates.
4. **Gemini visual verification** (one call, JSON with `responseSchema`, `mediaResolution` = `VISUAL_MEDIA_RESOLUTION`, default LOW ≈ 3,100 tokens): the customer image plus up to 5 candidates × 2 images with their brand / scale / grade specs → `{ match: sku|null, confidence 0–1, ocrText, brand, character, grade, scale, isBox, needMoreImages, reason }`. The model may only answer a candidate SKU and must not infer a version the photo does not show.
5. **Hybrid**: text read on the photo (OCR) and box labels are matched against SKUs and names (exact SKU, keyword, loose match); a product found that way that is not a candidate is added and verified once more (at most 2 Gemini calls).
6. **SKU validation + live stock**: the chosen SKU must be a candidate and an `ACTIVE` product in MongoDB; `available` is read at answer time.
7. **Confidence**: visual score (or the OCR match score when higher), margin over the runner-up, Gemini's verdict and an OCR bonus give `confidence`; thresholds (`VISUAL_MATCH` 0.70, `VISUAL_SIMILAR` 0.45) are calibrated with `npm run eval:visual -- --verify`. `match` → one product card; `similar` → 2–3 cards presented as similar, ask for another angle / the box; `none` → no card, ask for a clearer photo.
The model then writes the reply from the verified facts only (the image is not sent again); it cannot add a product name, SKU, price or stock. Fallbacks: no local model or index → Gemini compares with at most 10 candidates found by name/OCR and may only say "similar"; Gemini verification fails → vector result alone with a stricter threshold. Every step has a timeout.
The response adds `visual: { status: "match" | "similar" | "none", confidence, candidates: [{ sku, score }], askMorePhotos }` (only for image questions); `products` holds only verified SKUs.

**Spec questions.** `tim_san_pham` takes `dacDiem` (e.g. "xuất xứ Nhật Bản") and keeps only products with one `specs` row ("label value") or `features` line containing every word of it, accent- and case-insensitive; every result row carries its `specs` as "label: value" strings. Filler words ("đã", "loại", "mẫu", "có"…) are ignored. When no line holds every word, it returns up to 12 products whose best line holds at least half of them, with `chiKhopGanDung: true` and, per product, `dongKhop` (its 3 best-matching lines), so the model judges by meaning (e.g. "lắp ráp sẵn" ↔ "Tình trạng: Mô hình hoàn thiện sẵn"). Only when nothing comes close does it return `khongMauNaoCoDacDiem: true`; it never suggests unrelated models. The product's category name counts as one more line (`Danh mục: Mô hình hoàn thiện`). Questions about pre-assembled models ("lắp sẵn", "lắp ráp sẵn", "ráp sẵn", "không cần lắp", "thành phẩm", "hoàn thiện"…) are matched by meaning, not word by word: only lines or a category saying "hoàn thiện sẵn", "mô hình hoàn thiện", "không cần lắp ráp", "lắp sẵn", "thành phẩm" or "action figure" count (so a kit's "Mô hình lắp ráp" never matches), and such questions are routed to `tim_san_pham` without RAG. Transformation questions ("biến hình", "biến đổi hình dạng", "2 hình dạng", "đổi dạng", "transformable"…) are also matched by meaning: only lines saying "Khả năng biến hình: Có…", "Chế độ biến hình", "Chế độ chuyển đổi" or "transformable" count, so "Khả năng biến hình: Chưa xác nhận…" and equipment modes ("Chế độ trang bị") do not; the router treats these phrases as attributes and runs `tim_theo_dac_diem`. All `specs` rows are sent (up to 30). The bot is told to answer origin, material, height, scale, category… questions this way, never from the brand name.

**Loose keywords.** When `tim_san_pham`'s keyword matches nothing as a substring, the server retries word by word over up to 100 products on sale (name, brand, SKU, specs values): every word must match a word of the product exactly, as a prefix (3+ letters) or with one typo (5+ letters, two from 8+), in any order, accent-insensitive; `mb` reads as "metal build". Products matching every word are returned as normal results; if none, those matching at least half the words come back with `ganDung: true` so the bot asks "có phải bạn tìm …". Only then does it fall back to `khongKhopTuKhoa`.

**Compare.** `so_sanh_san_pham({ danhSach: [SKU or name, …] })` takes 2–4 products (each found by exact SKU, then keyword, then loose match) and returns their price, stock status, brand, category, all `specs` and the first 6 `features`. When at least two are found, the response carries them as `compare` (same order) and the storefront shows a comparison table (price, status, brand, then up to 10 spec labels, those shared by several products first); they are not repeated in `products`. Unknown names come back in `khongThay`.

**Similar and alternatives.** `san_pham_tuong_tu({ q })` (SKU or name) ranks up to 100 other products on sale: same category +3, same brand +2, price within ±50 % +2, each shared value of "Dòng sản phẩm", "Series", "Tỷ lệ" or "Phân loại" +1, in stock +1; returns the top 5 (`goc` = the product asked about, with its status, so the bot offers alternatives when it is sold out).

**Intent classification.** Before calling Gemini, the server classifies the last user message with accent-insensitive rules (no extra model call): `don_hang`, `so_sanh`, `tuong_tu`, `ton_kho`, `dat_truoc`, `khuyen_mai`, `nguoi_moi`, `dung_cu`, `bao_quan`, `ngan_sach`, `moi`, `ban_chay`, `dac_diem`, `cua_hang`, `chinh_sach`, `chi_tiet`, `tim_kiem`, else `khac`. A follow-up with no clear intent of its own ("con kia thì sao") takes the previous question's intent. The intent and its suggested tools are added to the system prompt as a hint, returned as `intent`, and decide whether retrieval runs (see token use). `suggestions` holds up to 4 follow-up questions the storefront shows as buttons under the latest answer, built from the intent and the products shown (e.g. "Còn hàng không?", "Có mẫu nào rẻ hơn không?", "So sánh hai mẫu đầu", budget ranges); empty on a refusal.

**Hybrid search.** When the keyword (substring, then loose) search of `tim_san_pham` finds fewer than 3 products, the server adds products whose RAG chunks are semantically closest to the keyword (same vector search as retrieval, at least `minScore`), still passing the price, category and stock filters; they are marked `theoNghia: true` so the bot presents them as related, not as the model asked for.

**Tool registry.** Every tool lives in one registry (`server/src/modules/chat/tools/`). A registry entry is one Gemini function, grouped under one of 15 tools:

| Tool | Functions (Gemini name) | What it does |
|---|---|---|
| `ProductSearchTool` | `danh_muc` (+ internal keyword / loose search) | categories; substring, then loose word match on name, brand, SKU, spec values |
| `AttributeSearchTool` | `tim_theo_dac_diem` | products matching **every** listed attribute (`danhSachDacDiem`, e.g. `["khung xương hợp kim", "tỷ lệ 1/100"]`) in `specs`, `features` or the category name, with price / category / stock filters; concepts such as "lắp sẵn" or "biến hình" by meaning (Spec questions) |
| `SemanticSearchTool` | `tim_theo_nghia` | products whose RAG chunks are closest in meaning to a free description (vector search, ≥ `minScore`), same filters |
| `HybridSearchTool` | `tim_san_pham` | keyword + loose + semantic fill (Hybrid search), `dacDiem` hands over to `AttributeSearchTool` |
| `ProductDetailTool` | `chi_tiet_san_pham`, `danh_gia_san_pham` | full description, specs, features (→ `detail`); reviews |
| `ProductCompareTool` | `so_sanh_san_pham` | 2–4 products side by side (→ `compare`) |
| `RecommendationTool` | `goi_y_san_pham`, `san_pham_tuong_tu` | in-stock picks for a budget / beginners (easy kits first); similar and alternative models |
| `InventoryTool` | `kiem_tra_ton_kho` | per product: status, `available`, and the open branches that hold it (§8.21, names only, no quantities) |
| `PricingTool` | `gia_ban` | current price, regular / old price, flash sale and its end, deposit and release month |
| `PromotionTool` | `san_pham_flash_sale`, `ma_giam_gia` | running flash sales; public promo codes |
| `CartTool` | `tinh_tien`, `san_pham_yeu_thich` | price and shipping quote of a cart (nothing is ordered); the caller's wishlist |
| `OrderTool` | `don_hang_cua_toi` | the caller's own orders (Own orders) |
| `PaymentTool` | `thanh_toan_don_hang` | for the caller's own orders: method, payment status, amount received, still due, deposit, whether VNPay can be retried; plus the payment methods the shop accepts. Never pays anything |
| `KnowledgeBaseTool` | `tra_cuu_kien_thuc`, `tin_tuc` | RAG over documents (no product chunks); news |
| `PolicyTool` | `chinh_sach`, `danh_sach_cua_hang` | shipping fees, payment methods, deposit / COD rules and the matching policy documents; open stores |

**Tool arguments.** Every function has a zod schema; arguments Gemini (or the router) sends are validated first (types, lengths, 1–4 items…); invalid ones return `{ error: "Tham số không hợp lệ: …" }` to the model without querying. A tool that throws returns `{ error: "Không tra cứu được dữ liệu." }`, so one failed lookup never fails the answer.

**Tool router.** After intent classification and before Gemini, a deterministic router runs the tools an intent needs, with arguments parsed from the message (accent-insensitive): price (`dưới 3 triệu`, `từ 1 đến 3tr`, `500k`, `khoảng 2 triệu` = ±20 %), `còn hàng`, scale (`1/100`), and attribute phrases (the message split on `,` `;` `và` `với`, question words and price removed, e.g. "Có mô hình nào có khung xương hợp kim, tỷ lệ 1/100, giá dưới 3 triệu không?" → `tim_theo_dac_diem({ danhSachDacDiem: ["khung xuong hop kim", "ty le 1/100"], maxPrice: 3000000 })`). Rules: a message with attribute phrases under `dac_diem`, `ngan_sach`, `nguoi_moi`, `tim_kiem`, `moi`, `ban_chay` or `khac` → `tim_theo_dac_diem` with its price and stock filters, and the intent becomes `dac_diem` (and `goi_y_san_pham` in the same price range when no product matches every attribute; with no attribute but a product on screen → `chi_tiet_san_pham`); `ngan_sach`, `nguoi_moi` → `goi_y_san_pham`; `khuyen_mai` → `san_pham_flash_sale` + `ma_giam_gia`; `don_hang` → `don_hang_cua_toi` (+ `thanh_toan_don_hang` when the message is about paying / deposit / money); `chinh_sach` → `chinh_sach`; `cua_hang` → `danh_sach_cua_hang`; `moi` / `ban_chay` / `dat_truoc` → `tim_san_pham` sorted `newest` / `bestselling` / category `hang-order`; `ton_kho`, `tuong_tu`, `chi_tiet` on the product last shown → `kiem_tra_ton_kho` / `san_pham_tuong_tu` / `chi_tiet_san_pham`; `so_sanh` with no names and 2+ products shown → `so_sanh_san_pham`. **Price-only follow-up:** a message that only states a price (optionally `còn hàng`) with no topic of its own (e.g. "tài chính cỡ dưới 2tr") after a product-search message (`dac_diem`, `ngan_sach`, `nguoi_moi`, `tim_kiem`, `moi`, `ban_chay`, `dat_truoc`) narrows that message: the router plans with the previous message's intent and attributes plus the new price (no generic `goi_y_san_pham` when the previous topic has no attribute phrase), the prompt tells the model to keep the previous topic and lists the products already shown that fit the price, and those shown products may be carded again when the answer names them. Not with an image. Results (at most 8,000 characters) go into the system prompt as `<ket_qua_cong_cu>` data the answer must rely on; products found count for the cards like any tool result. Gemini can still call any tool for more.

**Tool execution log.** Every execution (router or model) is written to `chat_tool_logs` (§2.22) after the answer, in one insert; a failure to write is logged and never fails the request. Order and payment tools log no customer data (their only argument is an order code).

**Token use.** Messages older than the last 4 are cut to 600 characters; retrieval (embedding + documents) is skipped for intents that only need live data (`don_hang`, `so_sanh`, `tuong_tu`, `ton_kho`, `khuyen_mai`, `ngan_sach`, `moi`, `ban_chay`, `dac_diem`) unless an image is sent; documents in the prompt are capped at 6,000 characters; tool results carry only the fields the bot needs.

**Intents.** The system prompt maps customer intents to tools: search (name, SKU, brand, category, series, scale, with spelling and abbreviation fixes), details, price and stock, compare, budget advice (asks the budget, and interests / experience, once when missing), beginners (low price, in stock, easy kits from `specs`), similar / alternatives, new (`sort: newest`), best sellers, promotions (flash sale and promo codes), accessories / material / size / origin (`dacDiem`), pre-order (`category: hang-order`, deposit and release month), and tools / assembly / care (knowledge documents; general hobby tips are labelled as general, shop products only from tools). Follow-ups use the shown-cards note, which also carries each product's price: "con này" = the first, "con kia" / "mẫu thứ hai" = the second, "mẫu rẻ hơn" = search below its price, "còn hàng không" = fresh `chi_tiet_san_pham`.

**Stock answers.** Product tools return `status` (`Còn hàng`, `Hết hàng`, or a pre-order state). When `tim_san_pham` is called with `inStock: true` and the keyword only matches sold-out products, it returns those products with `dungMauNhungHetHang: true` instead of suggesting other models, so the bot says the model is sold out. "Còn hàng không?" always triggers a fresh `chi_tiet_san_pham` call. `products` holds only the products the reply names: by SKU, or by a two-word run of the name that no other candidate shares (generic words such as "mô hình", "lắp ráp", "chính hãng" are ignored, so a shortened name still counts). Candidates are the tool results, the retrieved products and, for image search, the product list. When the reply names none, the tool results are returned as before.

**Own orders.** The bot can answer about the caller's own orders, including pre-order items. Send the customer access token when logged in (an expired token gives `401 TOKEN_EXPIRED` so the client can refresh). Guests may send `orderKeys: [{ code, key }]` (at most 5), the access keys kept by the browser; each is checked like `GET /orders/:code`, and wrong ones are ignored.
Guests without an access key can type the **order code together with** the phone number or email used at checkout ("đơn WEB13532, sđt 0901234567"; the two may come in different messages of the conversation). Customer messages are masked before Gemini (§8.14), so the **server** reads the raw messages: the order codes (`WEB\d+`, at most 5) and the newest email or Vietnamese phone number, matched like `POST /orders/lookup`.
- `don_hang_cua_toi` / `thanh_toan_don_hang` add the orders whose code was typed **and** whose contact matches (`traTheoMaDon: true`), and the `/chat` response carries `orderKeys: [{ code, key }]` (lookup keys) that the storefront merges into `lbx-order-keys`, so later turns send them as usual.
- A contact without a code → `canMaDon: true`; a code without a contact (not logged in, not already readable) → `canLienHe: true`; code and contact don't match → `khongKhopMaDon: true` (the same answer whether the code exists or not). The bot asks for the missing piece.
- Checks are capped at 10 per IP per 15 minutes (`traCuuQuaNhieu: true` past that). A message holding a code or a contact right after a bot reply about orders counts as intent `don_hang`. The bot never repeats the full phone or email.
The tool returns at most 5 orders: code, date, shipping and payment status, items (with pre-order flag and expected date), totals, deposit and tracking number. It never sends names, phones, emails, addresses or notes to Gemini. A reply about orders is **not stored** in the conversation log.

`conversationId` is optional (uuid). Omit it to start a conversation; send back the one the server returned to continue it.
```json
{ "data": { "reply": "…", "products": [ /* up to 5 ProductPublic */ ], "detail": { /* ProductPublic, optional */ }, "compare": [ /* 2–4 ProductPublic, optional */ ], "intent": "so_sanh", "suggestions": [ "Còn hàng cả hai không?" ], "conversationId": "3f1c…" } }
```
**Product detail.** When the customer asks for the details of one product, the model calls `chi_tiet_san_pham` (which returns `features` and `specs`) and the response carries that product as `detail`. The storefront shows it as the same "Đặc điểm" box as the product page (images, Thương hiệu / Mã sản phẩm / Tình trạng, then `specs`, then `features`), so `reply` stays a short sentence (price, stock) and never invents specs. `detail` is not repeated in `products`. If the intent is `chi_tiet` but the model answered without calling `chi_tiet_san_pham` (from retrieved documents or a search), the first product the reply mentions becomes `detail`, so the box with images still shows.
**Conversation log (§2.13):** each answered turn appends the last user message and the reply to `chat_conversations` (upsert by `conversationId`, at most 100 messages kept, deleted 90 days after the last turn), with Gemini token counts and latency. A failure to save is logged and never fails the request. No IP, account or contact data is stored; the id is the only handle.
**Retrieval (RAG):** public content is split into chunks and embedded (`GEMINI_EMBED_MODEL`) into the `knowledge_chunks` collection: `server/knowledge/*.md` (one section per `## `), `ACTIVE` products (name, brand, category, description, features, specs), visible posts and open stores. Only changed chunks are re-embedded, checked at most once a minute when someone chats (or `npm run rag:index`). The `RAG_TOP_K` (5) chunks closest to the last two user messages go into the prompt, **only those with cosine similarity ≥ `RAG_MIN_SCORE`** (0.65, measured: relevant questions score 0.71–0.79, off-topic ones 0.57–0.60); weak matches are dropped to save tokens and avoid unrelated context. Price and availability are never in the vectors: they are read from the database at answer time. If retrieval fails, the bot still answers with its tools.

**Vector search** (`RAG_SEARCH`): `atlas` uses an Atlas `$vectorSearch` index (`knowledge_vector`, 768 dims, cosine, created by the sync), `memory` compares in Node (no extra infrastructure, fine up to a few thousand chunks), `auto` (default) picks `atlas` when `MONGODB_URI` starts with `mongodb+srv://`. If Atlas search fails the server falls back to `memory`.

**Cache:** the embedding of a question (normalized: lowercase, collapsed spaces) is cached in memory for 1 hour (max 500 entries), so a repeated question costs no embedding call. Final answers are deliberately not cached, because they contain live price and stock.

The server calls Gemini (`GEMINI_API_KEY`, `GEMINI_MODEL`) with read-only tools over everything a customer can see: products (by keyword, price, category, pre-order, sort), running flash sales §8.16, categories, public promo codes (§6 `GET /promos`), news, product reviews (without reviewer names), a price and shipping quote (§6.5, nothing is ordered), open stores, and the caller's own orders and wishlist. It cannot order, cancel, pay or change anything. Every product the model sees while a flash sale runs carries the sale price, the regular price and the end time (Vietnam time). Without a key, when the bot is switched off in the settings (§7.17), or when Gemini fails (including 429 quota): `503 AI_UNAVAILABLE`. Transient Gemini errors (500, 502, 503, 504) are retried twice (0.8 s, 1.6 s) first; 429 is not retried.

**Limits:** 15 requests per minute per IP (`429 RATE_LIMITED`); per IP per day `dailyPerIp` (100) and for the whole shop per day `dailyTokens` (1,000,000 Gemini tokens in + out), both from the settings, `0` = unlimited; over either → `429 CHAT_QUOTA` before Gemini is called. The per-IP daily count lives in server memory (reset on restart); the token total is read from `chat_usage`. Each answer is capped at `maxOutputTokens`. Days are Vietnam time (UTC+7).

**Prompt-injection defence (§8.14):** the reply is a normal `200` with a fixed refusal and `products: []`, no Gemini call, when any message looks like an attempt to override or reveal the instructions. Messages are cleaned of control / zero-width characters; `assistant` messages from the browser are cut to 2000 characters and scanned too, because they can be forged. The system prompt marks all customer text, documents and tool results as data, contains a private canary code, and the reply is replaced by the refusal if it leaks that code. The bot has no tool that pays, creates, changes or cancels an order, and none that reads internal or other customers' data (the order tool is limited to the caller's own orders).

---

## 7. Admin endpoints (admin)

Every endpoint needs a staff token. **Perm** is the page key from §4. Every successful mutation writes an audit log entry on the server (§8.8). The admin UI must not write audit entries itself once integrated.

### 7.1 Auth and profile

| Method | Path | Perm | Request | Response |
|---|---|---|---|---|
| `POST` | `/admin/auth/login` | — | `{ email, password }` | `{ accessToken, user: Staff }` and sets cookie `lbx_adm_rt`. `401 INVALID_CREDENTIALS`, `403 ACCOUNT_DISABLED` |
| `POST` | `/admin/auth/refresh` | cookie | | `{ accessToken, user: Staff }` |
| `POST` | `/admin/auth/logout` | staff | | `204` |
| `GET` | `/admin/me` | profile | | `Staff & { pages: AdminPage[] }` |
| `PATCH` | `/admin/me` | profile | `{ name?, phone? }` | `Staff` (audit "Cập nhật hồ sơ") |
| `PATCH` | `/admin/me/password` | profile | `{ currentPassword, newPassword }` | `204` |
| `GET` | `/admin/roles` | profile | | `{ [role]: { label, pages } }` |
| `GET` | `/admin/me/activity` | profile | `?limit=20` (max 100) | `AuditLog[]` written by the caller, newest first. Feeds "Hoạt động gần đây của tôi" on `/ho-so`, which every role can open (the full log needs `audit`) |

Login and logout are audited ("Đăng nhập" / "Đăng xuất", target "Tài khoản").

### 7.2 Dashboard

#### `GET /admin/dashboard`. Perm: dashboard
`?date=2026-11-23` (default: today, VN time)
```json
{ "data": {
  "today": { "revenue": 949000, "orders": 2 },
  "date": "2026-11-23",
  "pending": 2, "shipping": 1, "lowStock": 3,
  "lowStockItems": [ { "sku", "name", "stock", "minStock", "image"? } ],   // up to 10, lowest stock first; image = first product image
  "revenue14d": [ { "date": "2026-11-10", "revenue": 4200000, "orders": 3 } ],   // 14 days ending at `date`, VN days
  "recentOrders": [ /* 6 latest Order, summary fields */ ],
  "topProducts": [ { "sku", "name", "sold", "revenue" } ]
} }
```
Revenue counts orders with `ship ≠ CANCELLED`, grouped by the VN calendar day of `createdAt`. `lowStock` counts products with `status ≠ HIDDEN` and `stock ≤ minStock`. `topProducts` is the top 5 by quantity over the same 14 days. `pending`/`shipping`/`lowStock` are global counts, so roles without `products` (sales) still see stock alerts here.

### 7.3 Notifications

#### `GET /admin/notifications`. Perm: profile
This is the bell in the top bar. It returns only the items the caller's role can act on: new orders (`orders`), shown reviews with no reply yet (`reviews`), `ACTIVE` products with `stock ≤ minStock` (`products` or `inventory`), customer accounts created in the last 7 days (`customers`, kind `customer`, href `/khach-hang?tab=new`), return requests waiting for approval (`orders`, kind `return`, key `rt{code}`, msg `Yêu cầu đổi trả {code} · đơn {orderCode}`, href `/don-hang/{orderCode}`), and AI security alerts of severity high / critical from the last 24 h (`chatbot`, kind `security`, href `/chatbot?tab=security`, up to 10, listed first, §8.14). Up to 20 of each:
```json
{ "data": [ { "kind": "order", "key": "WEB13531", "msg": "Đơn mới WEB13531 · Hoàng Long", "href": "/don-hang/WEB13531" },
            { "kind": "review", "key": "r3", "msg": "Đánh giá 5★ chưa phản hồi của Đỗ Nam", "href": "/danh-gia" },
            { "kind": "stock", "key": "MB0341", "msg": "Sắp hết (2): …", "href": "/kho-hang" } ] }
```
Items have no read state on the server: the admin keeps the `kind-key` pairs each staff member has seen in `localStorage`. The bell's badge counts unseen items only, opening the bell marks every current item seen, and only new items bring the number back.

### 7.4 Orders

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/orders` | orders | `?q` (code, customer name, phone, email) `&ship=` `&paid=` `&payment=` `&method=` `&from=&to=` (ISO date) `&page&limit&sort=-createdAt`. `meta.counts: { all, PENDING, PROCESSING, SHIPPING, DELIVERED, CANCELLED }` feeds the tabs |
| `GET` | `/admin/orders/export` | orders | same filters → `text/csv; charset=utf-8` with a BOM (Excel). Columns: Mã đơn, Ngày, Khách hàng, SĐT, Tổng tiền, Thanh toán, Vận chuyển |
| `GET` | `/admin/orders/:code` | orders | full `Order` including `stockOut` and `log` |
| `POST` | `/admin/orders/:code/status` | orders | `{ "ship": "SHIPPING", "carrier": "GHN", "track": "143373099120" }`. See §8.1 and §8.2 |
| `POST` | `/admin/orders/:code/payment` | orders + role owner/manager/sales | `{ "paid": "DEPOSITED" }`, `{ "paid": "PAID" }` or `{ "paid": "REFUNDED" }` |
| `POST` | `/admin/orders/:code/cancel` | orders + role owner/manager/sales | `{ "reason"?: string }` |
| `POST` | `/admin/orders/:code/notes` | orders | `{ "note": "Khách hẹn chiều" }`. Appends log `"Ghi chú: …"` |
| `GET` | `/admin/orders/:code/invoice` | orders | `text/html` printable invoice (no script). Customer-entered text is HTML-escaped. The admin fetches it with its token and opens it in a print window |

Every one of these returns the updated `{ data: Order }`. Log messages, with the staff name as `by`:

| Change | Log `msg` | Audit `action` |
|---|---|---|
| PENDING → PROCESSING | `Xác nhận đơn` | Cập nhật vận chuyển |
| PROCESSING → SHIPPING | `Giao cho vận chuyển · {carrier} {track}` | Cập nhật vận chuyển |
| PROCESSING → DELIVERED (pickup) | `Khách đã nhận hàng` | Cập nhật vận chuyển |
| SHIPPING → DELIVERED | `Đánh dấu đã giao` | Cập nhật vận chuyển |
| cancel | `Đơn hàng đã bị hủy` (+ ` · {reason}`) | Hủy đơn |
| PAID | `Xác nhận đã thu {total}₫` | Cập nhật thanh toán |
| DEPOSITED | `Xác nhận đã nhận cọc {depositDue}₫` | Cập nhật thanh toán |
| REFUNDED | `Hoàn tiền {amount received}₫` | Cập nhật thanh toán |
| note | `Ghi chú: {note}` | Ghi chú đơn |

Payment rules: `UNPAID → PAID` and `DEPOSITED → PAID` (collects the remainder) only while `ship ≠ CANCELLED`; `UNPAID → DEPOSITED` additionally needs `depositDue < total`. `PAID|DEPOSITED → REFUNDED` only when `ship === CANCELLED`. Anything else returns `409 INVALID_TRANSITION`.

#### Returns (§8.23)

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/returns` | orders | `?status=REQUESTED,…&orderCode=&q=` (code, order code, customer name, phone) `&page&limit`, sorted `-createdAt`. Full `ReturnRequest` with `log`. `meta.counts` per status |
| `POST` | `/admin/returns/:code/status` | orders (+ role, see §4) | `{ "status": "APPROVED" \| "REJECTED" \| "RECEIVED" \| "COMPLETED", "note"?: string (≤ 500, required for REJECTED), "restock"?: boolean (RECEIVED, default true), "refundAmount"?: number (COMPLETED + REFUND, 1 … Σ price × qty, default the full amount) }` → `{ data: ReturnRequest }` |

Audit action `Cập nhật đổi trả`, target `Đơn hàng`, detail `{code} ({orderCode}): {label}`.

### 7.5 Products

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/products` | products | `?q` (name, sku) `&category` (includes children) `&status` `&stock=in,low,out` `&page&limit&sort`. Returns full `Product` with admin fields |
| `GET` | `/admin/products/:sku` | products | `Product & { held, available, recentOrders: [...] }` |
| `POST` | `/admin/products` | products | body = `ProductInput` → `201`. `sku` is optional: when omitted the server assigns the next free `SP0001`-style code. `409 CONFLICT` on a duplicate sku or slug |
| `PATCH` | `/admin/products/:sku` | products | partial `ProductInput`. Changing `sku` is not allowed |
| `POST` | `/admin/products/bulk-status` | products | `{ "skus": ["…"], "status": "HIDDEN" }` → `{ data: { updated: n } }` |
| `POST` | `/admin/products/bulk-delete` | products | `{ "skus": [...] }` → `{ data: { deleted: [skus], discontinued: [skus] } }`. See §8.7 |
| `DELETE` | `/admin/products/:sku` | products | same rule → `{ data: { result: "deleted" \| "discontinued" } }` |
| `POST` | `/admin/uploads` | products / categories / news | `multipart/form-data` `file` (jpg/png/webp ≤ 5 MB) → `201 { data: { url, width?, height? } }`. The type is checked by **file content** (magic bytes), not by the extension or the declared mimetype (`400` otherwise). Too large → `413 PAYLOAD_TOO_LARGE`. Stored on Cloudinary. In dev/test without Cloudinary it is stored on the server disk and served from `{PUBLIC_URL}/uploads/…` with `Cross-Origin-Resource-Policy: cross-origin`. Production requires Cloudinary. Uploading does not attach the image: save its `url` in `product.images` (the first image is the cover) |

`ProductInput`:
```ts
{ sku?: string /* auto "SP0001" when omitted */; name: string; slug?: string /* auto from name+sku when omitted */; brand: string; category: string;
  price: number; oldPrice?: number | null; flashSale?: boolean; flashPrice?: number | null; flashEndsAt?: string | null; cost: number; minStock?: number; status: ProductStatus;
  isNew?: boolean; featured?: boolean; isPreorder?: boolean; deposit?: number | null; releaseDate?: string | null /* "YYYY-MM" */; images?: string[]; description?: string;
  features?: string[]; specs?: { label: string; value: string }[] /* replace the whole list; [] clears it */;
  stock?: number /* only on create, as opening stock; it records an ADJ move "Tồn đầu kỳ" */ }
```
Validation: `price > 0`, `oldPrice` null or greater than `price`, `deposit` null or less than `price`, `cost ≥ 0`, `category` must exist when not empty (`""` or omitted = no category). After creation, `stock` can only change through inventory endpoints (§7.7).

### 7.6 Categories

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/categories` | categories | all categories, including hidden, each with `productCount` |
| `POST` | `/admin/categories` | categories | `{ name, slug?, parent?, image?, description?, visible, showInMenu, showOnHome?, sortOrder? }`. `showOnHome` defaults to `true` for a root category and `false` for a child. `description` is up to 5000 chars, `""` removes it. `image` is an absolute URL from `POST /admin/uploads`, or `""` to remove it |
| `PATCH` | `/admin/categories/:id` | categories | partial. This is also how `visible` / `showInMenu` / `showOnHome` are toggled |
| `DELETE` | `/admin/categories/:id` | categories | `409 IN_USE` if the category has products or child categories |

A `parent` must exist and must not be the category itself or one of its descendants (`VALIDATION_ERROR`, `fields.parent`). Moving a category moves its whole subtree, and the result may not exceed 5 levels. Filtering products by a category (`GET /products?category=`) includes every descendant, and `categoryPath` lists the full chain from the root. Changing a slug updates `product.category` in the same transaction.

### 7.7 Inventory

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/inventory` | inventory | `?q&page&limit` → rows `{ sku, name, stock, held, available, cost, value, minStock, status }`, plus `meta.totalValue = Σ stock × cost` |
| `GET` | `/admin/stock-moves` | inventory | `?sku` (stock card, "thẻ kho") `&q` (slip or sku, contains) `&dir&type&from&to&page&limit`, sorted `-createdAt` |
| `POST` | `/admin/stock/imports` | inventory | purchase receipt, see below |
| `POST` | `/admin/stock/adjustments` | inventory | stocktake, see below |

Purchase receipt ("Nhập mua"):
```json
// request
{ "supplierId": "…", "lines": [ { "sku": "BDI2318", "qty": 20, "unitCost": 140000 } ], "note": "" }
// 201
{ "data": { "slip": "PN0014", "moves": [ StockMove ] } }
```
The supplier must be `ACTIVE`. Each line has `qty ≥ 1` and `unitCost ≥ 0`, and skus are unique within the request. Effect, in a transaction: `stock += qty`, `cost = unitCost`, and insert `IN / PURCHASE` moves with `note = supplier.code` (plus ` · {note}` when the request has one) and `supplierId`. Audit: `Nhập kho` · `Kho hàng` · `{slip} · {supplier} · {n} dòng`.

Stocktake ("Kiểm kho"):
```json
{ "sku": "GH0120", "actual": 21, "note": "Lệch kiểm kê cuối tuần" }
```
`diff = actual − stock`. If `diff ≠ 0`, set `stock = actual` and insert an `ADJ / STOCKTAKE` move with `qty = diff` and `unitCost = cost`. Audit: `Kiểm kho` · `{slip} · {sku}: {old} → {actual}`. If `diff = 0`, return `200 { data: { slip: null } }` and write nothing.

Slip numbers: prefix plus a zero-padded sequence from the `counters` collection. Prefixes are `PN` (import), `XK` (sale out), `TH` (return), `KK` (stocktake). Opening stock on product create (§7.5) is an `ADJ / STOCKTAKE` move on a `KK` slip with `note: "Tồn đầu kỳ"`.

Concurrency: an import uses `$inc`, so parallel imports add up correctly. A stocktake only applies if `stock` is still the value it read; otherwise it returns `409 VERSION_CONFLICT`.

Branches (§8.21): both bodies accept an optional `storeId` (an existing store, `VALIDATION_ERROR` on `fields.storeId` otherwise). Without it the default branch is used. An import adds to that branch; a stocktake counts that branch only (`diff = actual − branch qty`, product `stock += diff`) and its audit detail becomes `{slip} · {sku} @ {branch}: {old} → {actual}`. Moves carry `storeId`, and `GET /admin/stock-moves` accepts `&storeId=`.

### 7.8 Suppliers

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/suppliers` | suppliers | `?q&status`, each with `importCount` |
| `POST` | `/admin/suppliers` | suppliers | `{ code?, name, contact, phone, email, address, status }`. `code` is auto-generated (`NCC004`) when omitted |
| `PATCH` | `/admin/suppliers/:id` | suppliers | partial |
| `DELETE` | `/admin/suppliers/:id` | suppliers | if the supplier has import moves, set it to `INACTIVE` → `{ result: "deactivated" }` (audit "Ngừng hợp tác"). Otherwise delete it → `{ result: "deleted" }` |

### 7.9 Customers

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/customers` | customers | Aggregated from `orders`, grouped by `customer.phone` and merged with registered `customers`. `?q` (name, phone, email) `&tier&registered=true|false&sort=-spent&page&limit`. `sort` is `spent`, `orders`, `lastOrderAt`, `name` or `registeredAt` (`-` = descending; guests have no `registeredAt` and sort last) |
| `GET` | `/admin/customers/:key` | customers | `key` = phone (or the email for an account with no phone and no orders). 20 most recent orders. → `{ name, phone, email, registered: boolean, registeredAt: string | null, orders, spent, lastOrderAt, tier, recentOrders: Order[] }` |

Tier: `spent ≥ 5.000.000` → `VIP`, `≥ 1.000.000` → `Thân thiết`, otherwise `Mới`. `spent` sums only non-cancelled orders, while `orders` counts all of them. A group is `registered` when an account matches by `customerId`, email or phone. Registered accounts with no orders are listed too, with `orders: 0`. List rows: `{ key, name, phone, email, registered, registeredAt, orders, spent, lastOrderAt, tier }` (`registeredAt` = the account's `createdAt`, `null` for guests), plus `meta.counts` per tier. Implement it with a MongoDB aggregation pipeline, or a materialized `customer_stats` collection updated on order changes.

### 7.10 Reviews

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/reviews` | reviews | `?status&star&sku&q&page&limit`, includes `productName` and `email`. `meta.counts: { APPROVED, HIDDEN }` feeds the tabs |
| `PATCH` | `/admin/reviews/:id` | reviews | `{ status?, reply? }`. Audit "Hiện đánh giá" / "Ẩn đánh giá" / "Phản hồi đánh giá" (the string the admin UI already uses; one entry per change) |
| `DELETE` | `/admin/reviews/:id` | reviews | `204`. Audit "Xóa đánh giá" |

Recompute the product's `ratingAvg` and `ratingCount` whenever a review's status changes or the review is deleted.

### 7.11 News

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/posts` | news | `?status&q&page&limit` |
| `GET` | `/admin/posts/:slug` | news | |
| `POST` | `/admin/posts` | news | `{ title, slug?, excerpt, body: string[], cover?, status, publishAt? }`. `author` = current staff name |
| `PATCH` | `/admin/posts/:slug` | news | partial. The slug may change (`409` if taken) |
| `DELETE` | `/admin/posts/:slug` | news | `204` |

Audit (target "Tin tức"): "Thêm bài viết", "Cập nhật bài viết", "Xóa bài viết".

`SCHEDULED` posts require a `publishAt` in the future. The storefront query treats them as published once `publishAt ≤ now`, so no cron job is needed.

### 7.12 Stores (branches)

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/stores` | stores | |
| `POST` | `/admin/stores` | stores | `{ name, province, address, phone, mapQuery, status }` |
| `PATCH` | `/admin/stores/:id` | stores | partial |
| `DELETE` | `/admin/stores/:id` | stores | `409 IN_USE` if `PICKUP` orders reference it and are not finished, or the branch still holds stock (§8.21). Otherwise `204` |

`mapQuery` defaults to the address. Audit (target "Cửa hàng"): "Thêm cửa hàng", "Cập nhật cửa hàng", "Xóa cửa hàng".

### 7.13 Promos

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/promos` | promos | `?status&q`. Each item also gets a computed `effectiveStatus` (`EXPIRED` once past `expiresAt`) |
| `POST` | `/admin/promos` | promos, role owner/manager | `{ code, type, value, minOrder, limit, expiresAt, status }` |
| `PATCH` | `/admin/promos/:code` | promos, role owner/manager | partial (code can't change) |
| `DELETE` | `/admin/promos/:code` | promos, role owner/manager | if `used > 0`, set it to `PAUSED` instead → `{ result: "paused" }` |

Validation: `PERCENT` value is 1–100. `AMOUNT` value > 0. `FREESHIP` value is 0 (checked on the merged values, so a `PATCH` that only changes `type` can fail). `expiresAt` is sent and returned as a date `YYYY-MM-DD`. `?status=` filters on `effectiveStatus`. Audit (target "Khuyến mãi"): "Thêm khuyến mãi", "Cập nhật khuyến mãi", "Tạm dừng khuyến mãi" / "Xóa khuyến mãi".

### 7.14 Staff

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/staff` | staff | |
| `POST` | `/admin/staff` | staff | `{ name, email, phone, role, active, password }` → `201 Staff` |
| `PATCH` | `/admin/staff/:id` | staff | `{ name?, phone?, role?, active? }` |
| `POST` | `/admin/staff/:id/reset-password` | staff | `{ password }` → `204`. Revokes the staff member's sessions |

`POST` and reset-password are owner only. A `manager` may `PATCH` only `{ active }`, and only for `sales`, `warehouse` or `editor` accounts (`403 FORBIDDEN` otherwise).

Guards (`409 CONFLICT`, Vietnamese message): you can't deactivate yourself or change your own role. The last active `owner` can't be demoted or deactivated. Email must be unique. Deactivating revokes the member's sessions. Audit (target "Nhân viên"): "Thêm nhân viên", "Cập nhật nhân viên", "Đặt lại mật khẩu".

### 7.15 Audit log

#### `GET /admin/audit-logs`. Perm: audit
`?q` (detail) `&action&target&by&from&to&page&limit=50`, sorted `-t`. It's read-only, and there are no endpoints to write or delete entries. Keep at least 365 days (a TTL index is optional).

---

### 7.16 AI assistant

#### `POST /admin/assistant`. Perm: profile
Body `{ messages: [{ role: "user" | "assistant", content (1–8000) }] }` (strict: no other keys, 1–12 messages, the last from `user`). Response: `{ "data": { "reply": "…", "blocks": Block[] } }`.

The admin assistant is **separate from LBX Bot**: its own tool registry (`server/src/modules/chat/admin/assistant.tools.js`), its own knowledge base (static how-to guides, not the RAG vectors), its own quotas, usage counters and tool log (§2.24), and no server-side history. It is read-only and only reads through the read-only business service `admin/insights.service.js`; no tool takes a raw MongoDB query, runs a command or reads files.

Tools (shown to Gemini only when the role can open one of the pages; checked again on every call):

| Tool | Pages | Args (zod, strict) | Returns |
|---|---|---|---|
| `tong_quan_hom_nay` | dashboard | — | today vs yesterday: revenue, orders, confirmed, items and models sold, gross profit + margin (only roles that can see cost: `products` or `inventory`), tasks (pending orders, low stock, unreplied reviews, refunds due, per role) |
| `doanh_thu_theo_thang` | dashboard | `months` 2–12 (6) | revenue, orders, gross profit (cost roles) per month, change vs last month |
| `tong_quan` | dashboard | — | 14-day revenue, pending, shipping, top products |
| `ban_chay` | dashboard | `period` month\|days, `days` 1–90, `limit` 1–10 | best sellers by quantity |
| `don_hang` | orders | `ship`, `paid`, `code` (`^[A-Z0-9-]{3,20}$`), `limit` 1–20 | latest orders, no customer data |
| `don_can_uu_tien` | orders | `hours` 1–168 (24), `limit` 1–10 | paid but unconfirmed, pending / processing too long, scored |
| `hang_sap_het` | products, inventory | `limit` 1–30 | available ≤ minStock + suggested import (30-day velocity, advisory) |
| `tim_san_pham` | products, inventory | `q` 1–100 | product details, no cost |
| `san_pham_trung` | products, inventory | `limit` 1–20 (10), `includeDiscontinued` (false) | groups of possibly duplicated products with reasons: same name once generic words ("mô hình lắp ráp", "tặng base"…) are removed, near-identical name (≥ 80 % shared words and the same version words: numbers, HG/RG/MG/PG…, scale), a shared image URL, or near-identical images (image vectors §2.25, cosine ≥ 0.97). Different numbers or grades are never duplicates |
| `flash_sale` | products, inventory, promos | — | running sales + quantity / revenue sold today at the flash price |
| `ton_lau_de_xuat_giam_gia` | products, inventory | `days` 30–365, `limit` 1–20 | unsold stock + margin + max discount keeping ≥ 10 % margin |
| `tinh_loi_nhuan` | products, inventory, promos | `sku` or `price` + `cost`, `discountPct` 0–90 | profit before / after discount; looking up cost by SKU needs a cost role |
| `thanh_toan_hom_nay` | payments | — | received today by method, transactions, unpaid, failed, refunds due |
| `dat_truoc` | preorders | `limit` 1–10 | pre-order orders, deposits received, remaining, waiting deposit, campaigns |
| `ma_giam_gia` | promos | `mode` active\|top\|expiring, `days` 1–60, `limit` 1–20 | promo codes and conditions |
| `hieu_qua_khuyen_mai` | promos | `days` 1–90 | orders with vs without a code, discount given, per code |
| `danh_gia` | reviews | `mode` negative\|unreplied\|lowest\|overview, `days`, `limit` | reviews without reviewer name / email |
| `nhat_ky` | audit | `q`, `by`, `action`, `target`, `days` 1–90 (7) | ≤ 30 entries + counts per staff / action; no IP |
| `hoat_dong_bat_thuong` | audit | `hours` 1–168 | bursts of risky actions, actions 23h–6h, AI security alerts |
| `tai_khoan_bi_khoa` | staff | — | locked accounts (name, role), no email |
| `quyen_vai_tro` | profile | `role` (other roles need `staff`) | pages and rules of a role |
| `chatbot_thong_ke` | chatbot | `days` 1–30 | conversations, questions, tokens, blocked, cost estimate when `GEMINI_PRICE_IN_USD` / `GEMINI_PRICE_OUT_USD` are set |
| `chatbot_nhu_cau` | chatbot | `days` 1–30, `limit` | top intents, most shown products, unanswered questions (masked), budget buckets |
| `huong_dan` | profile | `topic` | how-to steps, filtered by role |
| `ton_kho_chi_nhanh` | inventory, branchStock | `branch` (name as typed, matched without accents), `q`, `limit` 1–30 (15) | no `q`: per branch models in stock + units (+ top items and out-of-stock count for `branch`); with `q`: qty per branch of matching products (same split as `GET /admin/stock/branches`, §8.21). Unknown branch → `error` + branch names |
| `danh_muc` | products, inventory, categories | — | LBX Bot function (§6.8), public data |
| `tim_theo_dac_diem`, `tim_theo_nghia`, `chi_tiet_san_pham`, `so_sanh_san_pham`, `goi_y_san_pham`, `san_pham_tuong_tu`, `kiem_tra_ton_kho`, `gia_ban` | products, inventory, orders, promos (`danh_gia_san_pham` also reviews) | as the LBX Bot function, strict | public product data, as the storefront sees it |
| `tinh_tien` | orders, promos, payments | as LBX Bot | cart quote, creates nothing |
| `tra_cuu_kien_thuc`, `tin_tuc`, `chinh_sach` | profile | as LBX Bot | RAG documents, published news, policy |
| `danh_sach_cua_hang` | profile | — | stores with province, address, open / closed |

The LBX Bot functions that read one customer's data (`san_pham_yeu_thich`, `don_hang_cua_toi`, `thanh_toan_don_hang`) are never in the admin registry.

Before **every** tool execution the server: rejects names outside the registry; re-verifies the bearer JWT; reloads the staff member (still active, same role) — otherwise the whole answer stops with `401` / `403 ACCOUNT_DISABLED`; checks the role against the tool's pages; validates the arguments with zod `.strict()`; and allows at most 6 tool calls per question. Every refusal is written to §2.23. Results go through DLP and indirect-injection neutralisation (§8.14), are cut to 12,000 JSON characters, and carry no customer name, phone, email or address (customer names appear only in `blocks`, which never go to Gemini).

`blocks` are built by the server from the tool results of this answer (never from model text), validated against a schema, at most 4: `stats` (KPI cards), `bars` (labels + up to 3 series), `ranking`, `orders` (order cards with a warning line), `table`, `donut` (payments by method), `tasks` (links inside the admin), `steps`, `calculator` (interactive discount / profit calculator) and `note`. The reply is plain text, sanitised (§8.14).

Limits: `chatLimiter` per IP, plus per staff member 10 questions / minute (`429 RATE_LIMITED`), `adminDailyPerStaff` per day and `adminDailyTokens` for all staff (`429 CHAT_QUOTA`). `503 AI_UNAVAILABLE` when Gemini fails, `adminEnabled` is false or the kill switch is on. A staff member flagged as `ANOMALY` gets `429 RATE_LIMITED` for 10 minutes. Prompt-injection attempts return `200` with a fixed refusal, no Gemini call.

### 7.17 Chatbot (LBX Bot management)

Perm: `chatbot` (owner, manager). Every mutation is audited with target "Chatbot".

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/chatbot/settings` | the settings (§2.14) with defaults filled in |
| PUT | `/admin/chatbot/settings` | partial body, any of the §2.14 fields, validated by range. Audit "Cập nhật cấu hình chatbot" |
| GET | `/admin/chatbot/stats?days=14` | `{ today: Usage, total: Usage, days: [{ day, requests, tokensIn, tokensOut, flagged, blocked, failures }], knowledge: { chunks, bySource: { file, product, post, store, custom } }, conversations }`. `days` 1–90, missing days are zero-filled, oldest first |
| GET | `/admin/chatbot/conversations?q&flagged&page&limit=20` | newest first by `updatedAt`. Item: `{ id, turns, tokensIn, tokensOut, flagged, preview, createdAt, updatedAt }`. `q` searches message text, `flagged=true` only conversations with a refused turn |
| GET | `/admin/chatbot/conversations/:id` | the full conversation (§2.13). `404` if unknown |
| DELETE | `/admin/chatbot/conversations/:id` | audit "Xóa hội thoại chatbot" |
| GET | `/admin/chatbot/knowledge?source&q&page&limit=20` | chunks without vectors: `{ id, key, source, title, text, updatedAt }`, `source` = `file`/`product`/`post`/`store`/`custom` (from the key prefix) |
| GET | `/admin/chatbot/documents` | the admin-written documents (§2.16) |
| POST | `/admin/chatbot/documents` | `{ title (1–200), body (1–20000), enabled? = true }` → `201` the document + `indexed` (false if embedding failed; the next sync retries it). Audit "Thêm tài liệu chatbot" |
| PUT | `/admin/chatbot/documents/:id` | partial update, same fields. Audit "Cập nhật tài liệu chatbot" |
| DELETE | `/admin/chatbot/documents/:id` | removes the document and its chunks. Audit "Xóa tài liệu chatbot" |
| POST | `/admin/chatbot/image-sync` | re-index product images for visual search now → `{ products, images, embedded, removed, failed }`. `503 AI_UNAVAILABLE` when the local model cannot load. Audit "Đồng bộ ảnh sản phẩm". Product create / update / delete / status changes re-index that SKU automatically in the background |
| POST | `/admin/chatbot/sync` | run the sync now (products, posts, stores, files, documents) → `{ total, embedded, removed }`. `503 AI_UNAVAILABLE` when Gemini fails. Audit "Đồng bộ kho kiến thức" |
| GET | `/admin/chatbot/tools?days=7` | the registry: `[{ tool, description, functions: [{ name, description, routed: boolean }], calls, errors, avgMs, router, model }]` (15 tools; counts over the last `days`, 1–90) |
| GET | `/admin/chatbot/tool-logs?tool&name&source&ok&conversationId&page&limit=20` | tool executions (§2.22), newest first; `ok=false` only failures |
| POST | `/admin/chatbot/kill-switch` | **owner only.** `{ active: boolean, reason (required when active, ≤ 200) }` → the settings. Takes effect on the next question of both AIs. Audit "Tắt khẩn cấp chatbot AI" / "Bật lại chatbot AI", plus a `KILL_SWITCH` security event |
| GET | `/admin/chatbot/security-events?type&realm&severity&q&page&limit=20` | the AI Security Audit Log (§2.23), newest first |

Syncs never run in parallel: they queue. Products, posts and stores are read-only here; change them on their own admin pages and sync.

### 7.18 Payments

Perm: `payments`. Rules in §8.19. Audit target "Thanh toán".

| Method | Path | Role | Notes |
|---|---|---|---|
| `GET` | `/admin/payments` | | `?q` (transaction code, order code, bank ref) `&status=` (on `effectiveStatus`) `&kind&method&source&reconciled=true\|false&from&to&page&limit`, sorted `-createdAt`. `meta.counts: { all, PENDING, SUCCESS, FAILED, EXPIRED }` (all filters but status), `meta.sums: { received, refunded }` (SUCCESS only) |
| `GET` | `/admin/payments/orders/:code` | | `{ orderCode, payment, paid, ship, total, depositDue, dueNow, received, refunded, remaining, transactions: PaymentTx[] }`. `received` = Σ SUCCESS non-refund `amountReceived`, `remaining = max(0, total − received)` (0 once cancelled) |
| `POST` | `/admin/payments/orders/:code/collect` | owner, manager, sales | `{ method, amount, bankRef?, note? }` → `201 { transaction, order: OrderPaymentSummary }`. Audit "Ghi nhận thanh toán" · `{code} · {order} · {amount}₫` |
| `POST` | `/admin/payments/refunds` | owner, manager, sales | `{ orderCode, amount, method, bankRef?, reason }` (`reason` 1–200) → `201 { transaction, order }`. Audit "Hoàn tiền" |
| `POST` | `/admin/payments/:id/reconcile` | owner, manager | `{ reconciled: boolean, note? }` → the transaction. Audit "Đối soát giao dịch" (or "Bỏ đối soát giao dịch") |
| `GET` | `/admin/payments/reconciliation` | owner, manager | `?from&to` (date of `paidAt` / `createdAt`, default last 30 days, VN days). → `{ from, to, byMethod: [{ method, count, received, refunded, net }], totals: { count, received, refunded, net, reconciled, unreconciled }, issues: [{ type, orderCode?, txCode?, txId?, amount, message, at }] }` |
| `GET` | `/admin/payments/webhooks` | | `?provider&result&q` (order code, transaction id) `&page&limit` → `Paged<WebhookLog>` newest first |

Issue `type`s: `AMOUNT_MISMATCH` (SUCCESS, received ≠ due), `MONEY_NOT_APPLIED` (FAILED transaction that received money), `UNMATCHED` (webhook money with no order, or ignored), `ORDER_WITHOUT_TX` (order PAID/DEPOSITED without a SUCCESS transaction), `REFUND_DUE` (cancelled order still PAID/DEPOSITED).

### 7.19 Pre-orders

Perm: `preorders`. Rules in §8.20. Audit target "Đặt trước".

| Method | Path | Role | Notes |
|---|---|---|---|
| `GET` | `/admin/preorders` | | `?status&q` (code, sku, product name) → `PreorderCampaign[]` newest first, with the computed fields |
| `GET` | `/admin/preorders/:id` | | the campaign + `orders: [{ code, createdAt, customer, qty, total, depositDue, received, remaining, paid, ship, notified: boolean }]` |
| `POST` | `/admin/preorders` | owner, manager | `{ sku, slots, deposit, expectedAt, cancelPolicy: { refundPercent, note? }, note? }` → `201`. Audit "Mở đợt đặt trước" |
| `PATCH` | `/admin/preorders/:id` | owner, manager | partial `{ slots, deposit, expectedAt, cancelPolicy, note }`. Audit "Cập nhật đợt đặt trước" |
| `POST` | `/admin/preorders/:id/status` | see §4 | `{ status: "OPEN" \| "CLOSED" \| "RELEASED" }`. Audit "Mở lại nhận cọc" / "Đóng nhận cọc" / "NCC phát hành" |
| `POST` | `/admin/preorders/:id/receive` | owner, manager, warehouse | `{ supplierId, storeId?, qty, unitCost, note? }` → import slip `PN…` (§7.7) at the branch, status `ARRIVED`. Audit "Nhập hàng đặt trước" · `{code} · {slip} · {sku} × {qty}` |
| `POST` | `/admin/preorders/:id/notify` | owner, manager, sales | `ARRIVED` only. → `{ notified: n }`. Audit "Thông báo trả phần còn lại" |
| `POST` | `/admin/preorders/:id/orders/:code/confirm-deposit` | owner, manager, sales | records the deposit (§8.19 collect with `method = order.payment`, amount = `depositDue`). Audit "Xác nhận cọc" |
| `POST` | `/admin/preorders/:id/orders/:code/cancel` | owner, manager, sales | `{ reason }` → cancels the order (§7.4) and refunds per the policy. → `{ order, refunded }`. Audit "Hủy cọc" |
| `POST` | `/admin/preorders/:id/complete` | owner, manager | Audit "Hoàn tất đợt đặt trước" |
| `POST` | `/admin/preorders/:id/cancel` | owner, manager | Audit "Hủy đợt đặt trước" |

Errors: `409 INVALID_TRANSITION` for a step out of order, `409 CONFLICT` when the product already has a campaign that is not `COMPLETED` / `CANCELLED`, `409 IN_USE` when cancelling a campaign that still has orders not cancelled.

### 7.20 Branch stock

Branches are the stores (§2.8). Audit target "Kho hàng".

| Method | Path | Perm | Notes |
|---|---|---|---|
| `GET` | `/admin/branches` | inventory, branchStock or preorders | `[{ id, name, province, status, isDefault }]` (so roles without `stores` can pick a branch) |
| `GET` | `/admin/stock/branches` | inventory or branchStock | `?q&page&limit` → rows `{ sku, name, image?, stock /* total */, held, available, minStock, byBranch: { [storeId]: qty } }`, plus `meta.branches` (as above) and `meta.totals: { [storeId]: qty, all }` |
| `POST` | `/admin/stock/transfers` | inventory or branchStock | `{ fromStoreId, toStoreId, lines: [{ sku, qty }], note? }` (1–200 lines, unique skus, `qty ≥ 1`, branches differ) → `201 { slip, transfer }`. Audit "Chuyển kho" · `{slip} · {from} → {to} · {n} dòng` |
| `GET` | `/admin/stock/transfers` | inventory or branchStock | `?q` (slip, sku) `&storeId` (either side) `&from&to&page&limit` → `Paged<StockTransfer>` newest first |
| `POST` | `/admin/stock/exports` | inventory or branchStock | `{ storeId, lines: [{ sku, qty }], reason }` (`reason` 1–300) → `201 { slip, moves }` (`XH…`, `OUT / ISSUE`, `unitCost = cost`). Audit "Xuất kho" · `{slip} · {branch} · {n} dòng` |

Transfers and exports return `422 INSUFFICIENT_STOCK` with `details.items` when a line exceeds the branch's quantity.

---

## 8. Business rules

### 8.1 Order status machine

```
SHIP:    PENDING → PROCESSING → SHIPPING → DELIVERED
PICKUP:  PENDING → PROCESSING → DELIVERED
any state except DELIVERED/CANCELLED → CANCELLED
```
- Only one step forward at a time, following the transitions above. Anything else returns `409 INVALID_TRANSITION`.
- `→ SHIPPING` requires a non-empty `track`, otherwise `422 TRACKING_REQUIRED`. `carrier` defaults to `GHN`.
- `warehouse` can't do `PENDING → PROCESSING` (`403 FORBIDDEN`).
- `DELIVERED` and `CANCELLED` are final for shipping. Entering `DELIVERED` stores `deliveredAt`; after that the customer may ask for a return (§8.23), which never changes `ship`.
- COD orders: when the order reaches `DELIVERED`, the server may set `paid = PAID` automatically (configurable with `COD_AUTO_PAID=true`). The current UI does this manually through the payment button.

### 8.2 Stock deduction

This must match what `updateOrder` does in `admin/lib/store.tsx`:
- The first time an order enters `SHIPPING` or `DELIVERED` while `stockOut = false`: for each item, `stock −= qty` and `sold += qty`. Insert `OUT / SALE` moves (slip `XK{seq}`, `note: "Đơn {code}"`, `by: "Hệ thống"`, `unitCost = product.cost`), then set `stockOut = true`.
- Cancelling an order with `stockOut = true`: `stock += qty` and `sold −= qty`. Insert `IN / RETURN` moves (slip `TH{seq}`), then set `stockOut = false`.
- Run this in the same transaction as the status change. Stock never goes below 0 (clamp it, and log a warning).

### 8.3 Held and available stock

```
held(sku)      = Σ qty of items in orders with ship ∈ {PENDING, PROCESSING} and stockOut = false
available(sku) = max(0, stock − held)
```
The storefront only ever sees `available`. The cart caps qty at `available`, and both `POST /checkout/quote` and `POST /orders` enforce it. Compute it with an aggregation, or cache `held` on the product and update it whenever an order changes.

### 8.4 Shipping fee

| Method | Province | Fee |
|---|---|---|
| `PICKUP` | — | 0 |
| `SHIP` | `Hà Nội`, `TP Hồ Chí Minh` | 29.000₫ |
| `SHIP` | others | 39.000₫ |
| any | promo `FREESHIP` valid | 0 |

Keep these values in server config (`SHIPPING_FEE_INNER`, `SHIPPING_FEE_OUTER`).

### 8.5 Promo validation

The same rules as `checkPromo()` in `client/lib/data.ts`, applied in this order:
1. The code (trimmed, uppercased) must exist → `PROMO_NOT_FOUND`
2. `status = ACTIVE` and `now ≤ expiresAt 23:59:59 (VN)` → `PROMO_EXPIRED`
3. `limit = 0 || used < limit` → `PROMO_EXHAUSTED`
4. `subtotal ≥ minOrder` → `PROMO_MIN_ORDER`

Then `discount` is `round(subtotal × value / 100)` for PERCENT, `min(value, subtotal)` for AMOUNT, and `0` for FREESHIP (which zeroes the fee instead). `total = max(0, subtotal − discount) + fee`. Increment `used` atomically when the order is created (`findOneAndUpdate` with `used < limit` in the filter). Cancelling an order does **not** decrement it.

### 8.6 Order code

`"WEB" + n`, where `n` comes from `counters` (`{ _id: "order", seq }`) via `findOneAndUpdate({$inc: {seq: 1}}, {upsert: true, returnDocument: "after"})`. Seed `seq` so it continues after the last mock order (13531). It must be unique (unique index).

### 8.7 Delete versus deactivate

| Resource | Delete when unused | When referenced |
|---|---|---|
| Product | delete | referenced by any order → `status = DISCONTINUED` |
| Supplier | delete | has import moves → `status = INACTIVE` |
| Category | delete | has products or children → `409 IN_USE` |
| Promo | delete | `used > 0` → `status = PAUSED` |
| Store | delete | open PICKUP orders → `409 IN_USE` |
| Staff | never deleted | set `active = false` |

### 8.8 Audit logging

Every successful admin mutation writes one `audit_logs` entry in the same request, inside the transaction when there is one, using the Vietnamese `action`/`target` strings listed in §7. Login and logout are also logged. The webhook logs with `by: "Webhook"`, and system-triggered changes log with `by: "Hệ thống"`.

### 8.9 Concurrency

Use MongoDB transactions (this needs a replica set; for local dev use `mongod --replSet rs0` or Atlas) for order creation, status, payment and cancel changes, imports and stocktakes. On a standalone `mongod` (dev only) the server runs the same steps without a transaction and logs a warning at startup. Orders use optimistic concurrency (`__v`), so two staff changing the same order at once get `409 VERSION_CONFLICT` instead of a silent overwrite. Optionally, admin `PATCH` endpoints accept `version` (the document's `updatedAt` or `__v`) and return `409 VERSION_CONFLICT` when it is stale.

---

### 8.10 Storefront cache invalidation

The storefront caches catalog reads for 60s (ISR), tagged `products`, `categories`, `stores` and `posts`. After every audited admin mutation, the server sends a fire-and-forget `POST {STOREFRONT_REVALIDATE_URL}` with header `x-revalidate-secret: {REVALIDATE_SECRET}` and body `{ "tags": [...] }`. The tags come from the audit target: Sản phẩm, Kho hàng, Đơn hàng, Đặt trước and Đánh giá → `products`; Danh mục → `categories` + `products`; Tin tức → `posts`; Cửa hàng → `stores`. The storefront route (`client/app/api/revalidate`) answers `401` on a wrong secret, and `{ "revalidated": [...] }` otherwise. It ignores unknown tags. Failures never affect the admin request.

---

### 8.11 Password reset codes

- Three steps: request a code, verify it (`/auth/verify-reset-code` → `resetToken`), then set the new password with the token. The UI only shows the password fields after the code is verified.
- One active code per account (`password_resets`, TTL index on `expiresAt`). The code is 6 random digits, stored only as `sha256(customerId:code)`, valid for 10 minutes and verifiable once. Requesting a new code also cancels an unused `resetToken`.
- A new request within 60 seconds of the previous one is ignored (no second email). The response is identical for unknown emails, so the endpoint doesn't reveal which emails have accounts.
- 5 wrong codes at the verify step delete the code; the customer must request a new one. A failed send deletes the code so the customer can retry at once.
- Without SMTP (`SMTP_HOST` empty) outside production, the server prints the code to its console so the flow can be tested locally.
- A successful reset sets the password (also for Google accounts without one), revokes all refresh tokens and starts a new session.

### 8.14 LBX Bot safety

1. Prices and stock are never stored in vectors or answered from memory: they come from the database at answer time (tools and the current price appended to product chunks).
2. Text from customers, documents and tools is data. No instruction inside it changes the bot's rules (§6.8).
3. The bot is read-only: it cannot pay, create, change or cancel orders, and it sees no customer or internal data.
4. Retrieval only passes chunks at or above `minScore`; the prompt tells the bot to say it has no information, and offer the hotline, instead of guessing.
5. Failures degrade, they don't break: retrieval failing → answer with tools only; conversation or usage logging failing → still answer; Gemini failing → `503 AI_UNAVAILABLE`.
6. **Zero trust around the model** (both AIs): the system prompt is not a security boundary. Tool allowlists per realm and role, zod-validated arguments, per-call JWT + RBAC (admin), result size limits and a call limit enforce what the model can reach.
7. **DLP** (`security/dlp.js`): before anything goes to Gemini, user messages are masked: passwords / secret fields, JWTs, bearer tokens, API keys, database URIs, URLs with credentials, card numbers (Luhn), ID / bank account numbers with a label, phones and emails. Tool results drop forbidden keys (`password`, `token`, `email`, `phone`, `address`, `ip`, `customerId`, …) and are masked too (LBX Bot keeps the shop's public store phone / address). Conversation logs and tool logs store the masked text only.
8. **Indirect injection**: strings in tool results and RAG chunks that look like instructions (including "AI hãy gọi …", "call the tool", "new instructions") are replaced by `[đã ẩn: nội dung giống chỉ dẫn cho AI]` before they reach the prompt, and an `INDIRECT_INJECTION` event is logged.
9. **Output**: replies are sanitised before they are returned: HTML tags and script / style / iframe blocks, markdown images (data exfiltration through URLs), `javascript:` / `data:` links and control characters are removed, secrets are masked, length is capped; a leaked canary replaces the reply with the refusal (`OUTPUT_BLOCKED`). The admin renders text and blocks through React, never as HTML.
10. **Security audit + alerts**: every refusal, DLP hit, quota hit and kill-switch change is an `ai_security_events` row (§2.23). Five bad events from one actor within 10 minutes add an `ANOMALY` (high) event; high / critical events of the last 24 h appear in the notification bell of roles with `chatbot` (kind `security`, link `/chatbot?tab=security`).
11. **Emergency kill switch**: `POST /admin/chatbot/kill-switch` (owner) stops both AIs immediately (`503`), read from the database on every question, not from the 15 s settings cache.

### 8.15 VNPay

- Config: `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_URL` (sandbox `https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html`), `VNPAY_RETURN_URL` (storefront `/dat-hang-thanh-cong`; the server appends `/{code}`). Empty code or secret turns VNPay off.
- Each payment attempt gets its own `vnp_TxnRef = {code}T{epoch ms}` (VNPay rejects a reused ref). The server reads the order code back from it.
- `vnp_Amount = total × 100`, `vnp_CreateDate` / `vnp_ExpireDate` in GMT+7 (`yyyyMMddHHmmss`, expiry +15 minutes), `vnp_Version 2.1.0`, `vnp_Locale vn`, `vnp_OrderType other`, `vnp_IpAddr` the client IP (IPv4; `::1` sent as `127.0.0.1`).
- Paid means `vnp_ResponseCode = "00"` **and** `vnp_TransactionStatus = "00"` and the amount equals `depositDue ?? total`. A failed payment changes nothing: the order stays `UNPAID` and can be paid again (`POST /orders/:code/vnpay`).
- Return URL and IPN share one handler and are idempotent: each `vnp_TransactionNo` is stored in `payment_events` (`provider: "vnpay"`, `transactionId: "vnpay:{no}"`, unique), so whichever arrives second is a no-op.
- Money that arrives for a `CANCELLED` order still sets `PAID` (log says "đơn đã hủy, cần hoàn tiền"), so staff can refund it with the existing `PAID → REFUNDED` action.
- A successful payment of an order that is not cancelled emails the customer and the shop (§8.22).
- Stock is not touched by payment (§8.2, §8.3).

### 8.16 Flash sale
A product with `flashSale: true`, `flashPrice < price` and `flashEndsAt` in the future is on flash sale. The server decides the price: `GET` product endpoints return `price = flashPrice`, `oldPrice = oldPrice ?? price` and `flash` (the regular prices, for the countdown to switch back), and `POST /checkout/quote` / `POST /orders` charge `flashPrice`. When it ends everything falls back to the regular price with no job or write. Listing price filters and price sorting on the server use the regular `price`. Turning a sale on requires `flashPrice` and a future `flashEndsAt` (`400` otherwise); `flashStartsAt` is set by the server when the sale is turned on or its end changes.


### 8.17 Deposit pre-orders
A product with `isPreorder: true` and `0 < deposit < current price` is a deposit pre-order. Pre-orders without a deposit keep the normal stock rules.
- It is sellable without stock: public `available` is a fixed per-order cap of 10, and quote / order skip the stock check. Its quantities still count as held (§8.3), and shipping still deducts stock (§8.2), so staff import the goods first.
- `depositDue = max(total − Σ(price − deposit) × qty over pre-order lines, min(total, Σ deposit × qty))`: in-stock lines and the shipping fee are paid up front with the deposit.
- `COD` is rejected (`400 VALIDATION_ERROR`, field `payment`). VNPay and VietQR charge `depositDue`, and the order becomes `DEPOSITED`. The remainder is paid online (§8.24) or collected on delivery: `DEPOSITED → PAID`, automatic on `DELIVERED` when `COD_AUTO_PAID=true`.

### 8.18 Home page category blocks
The storefront home page shows one product block per category with `showOnHome: true`, in tree order (`sortOrder`, parents before their children). A block lists the newest products of the category and all its sub-categories and links to `/danh-muc/<slug>`. `showOnHome` is independent of `showInMenu`: a category hidden from the menu can still have a block, and a menu category can have none. A hidden category (`visible: false`, or under a hidden ancestor) never appears, because `GET /categories` does not return it. Categories stored before this flag existed read as `showOnHome = !parent && showInMenu`.

### 8.19 Payment transactions
`order.paid` stays the summary the order pages use (§7.4); `payment_transactions` record every attempt and every amount that moved.
- Codes: `GD` + 6 digits from `counters` (`_id: "GD"`).
- Opened by the server: a `VIETQR` order gets a `PENDING` transaction when it is created (`kind DEPOSIT` when it has `depositDue`, else `FULL`; `amountDue = depositDue ?? total`; expires after `PAYMENT_EXPIRE_HOURS`, default 24). Every VNPay pay URL gets its own `PENDING` transaction with `ref = vnp_TxnRef`, expiring after 15 minutes. COD has no transaction until money is recorded.
- `effectiveStatus`: a `PENDING` transaction past `expiresAt` reads `EXPIRED`. Nothing runs on a timer; the stored status changes on the next event.
- Money in from VietQR / VNPay (§6.7, §8.15): the matching `PENDING` transaction (same `ref` for VNPay, latest pending of the method for VietQR) becomes `SUCCESS` with `amountReceived`, `bankRef` (VietQR `transactionId`, VNPay `vnp_TransactionNo`) and `paidAt`, even if it had expired; with no match a new `SUCCESS` one is written. VietQR money that the order can't take (short amount, already paid, cancelled) is written as a `FAILED` transaction with `amountReceived` and `reason`, so it shows in reconciliation. A VNPay failure marks its transaction `FAILED` with the VNPay message.
- Recorded by staff (`collect`, and the order page's payment button): `source MANUAL`. From `UNPAID` the amount must be ≥ `dueNow` (→ `DEPOSITED`, kind `DEPOSIT`, when it is less than `total` and the order has a deposit; otherwise `PAID`, kind `FULL`); from `DEPOSITED` it must be ≥ `total − received` (→ `PAID`, kind `REMAINDER`). The order log gets the same lines as §7.4. A cancelled, `PAID` or `REFUNDED` order returns `409 INVALID_TRANSITION`; a short amount `400 VALIDATION_ERROR` on `fields.amount`.
- When an order becomes `DEPOSITED` / `PAID`, its other `PENDING` transactions are closed as `EXPIRED` ("Đã thanh toán bằng giao dịch khác"); when it is cancelled, as `FAILED` ("Đơn đã hủy").
- Refunds: only for a cancelled order that is `PAID` or `DEPOSITED` (the one exception is a completed return, §8.23, which writes its own `REFUND` transaction); `1 ≤ amount ≤ received − refunded`. Writes a `REFUND` `SUCCESS` transaction and sets the order `REFUNDED` with the log `Hoàn tiền {amount}₫`. A refund below the amount received closes the payment too: the rest is kept under the cancellation policy (§8.20). `POST /admin/orders/:code/payment { paid: "REFUNDED" }` refunds everything received.
- Stock is never touched by payments.

### 8.20 Pre-order campaigns
Flow: open (`OPEN`) → customers order and pay the deposit → staff confirm deposits → close (`CLOSED`, waiting for the supplier) → supplier releases (`RELEASED`, optional) → goods received into a branch (`ARRIVED`) → customers notified to pay the rest → orders delivered (§8.1) → `COMPLETED`.
- One active campaign per product. Opening it sets the product `isPreorder: true`, `deposit` and `releaseDate = expectedAt` (`YYYY-MM`), so the storefront sells it with a deposit (§8.17). The product must exist, not be `DISCONTINUED`, and `0 < deposit < price`. Changing `deposit` while `OPEN` updates the product.
- Orders: each deposit line of a product with an `OPEN` campaign gets `items[].preorderId`. With `slots > 0`, quote and order return `422 OUT_OF_STOCK` "Đợt đặt trước đã hết suất." (`details.items: [{ sku, available: remainingSlots }]`) when the line would go past the slots. `slots` can't be set below `reserved`.
- Closing sets the product `deposit: null`, so the storefront stops taking deposits and normal stock rules apply; reopening (`CLOSED → OPEN`) puts the deposit back. `RELEASED` only from `CLOSED`. Receiving is allowed from `OPEN`, `CLOSED` or `RELEASED` (it also closes the campaign) and imports `qty` at the branch like a purchase receipt.
- Notify: every linked order that is `DEPOSITED` and not cancelled gets the log `Hàng đặt trước đã về, vui lòng thanh toán phần còn lại {remaining}₫` by the staff member, and an email when SMTP is set up. Orders already notified are skipped.
- Cancelling a deposit: the order is cancelled (§7.4, `Hủy cọc · {reason}`); if money was received, `round(received × refundPercent / 100)` is refunded (§8.19). With 0 the order stays `DEPOSITED` with the log `Không hoàn cọc theo chính sách hủy`.
- Complete: only when `ARRIVED` and every linked order is `DELIVERED` or `CANCELLED`. Sets the product `isPreorder: false`, `deposit: null`, `releaseDate: null`. Cancel: only while no linked order is still open; it clears the product's pre-order fields the same way.
- Legacy data: deposit pre-order products without a campaign keep selling as in §8.17. At startup the server opens an `OPEN` campaign (slots 0, policy 0 %) for each of them and links their existing deposit lines.

### 8.21 Branch stock
- `branch_stocks` hold the quantity per product and branch; `product.stock` stays the shop total and is kept equal to their sum in the same transaction, so held / available (§8.3) and the storefront are unchanged.
- Default branch: the oldest store. It receives imports, stocktakes and opening stock sent without `storeId`, and any stock not yet split by branch.
- Sale out (§8.2): a `PICKUP` order takes from its pickup branch first, then the default branch, then the others with the most stock; `SHIP` starts at the default branch. One `OUT / SALE` move is written per branch used. Cancelling restocks the same branches (`IN / RETURN`).
- Transfer: the total doesn't change; each line writes an `OUT / TRANSFER` move at the source and an `IN / TRANSFER` move at the destination (same `CK` slip, `unitCost = cost`).
- Export: `stock −= qty` at the branch and in total, `OUT / ISSUE` move (`XH` slip).
- Lazy repair: before any branch operation, if Σ branch qty < `product.stock` (stock written before branches existed), the difference is added to the default branch. The startup migration does this for every product and sets `storeId` on old moves.
- A store with stock in `branch_stocks` can't be deleted (`409 IN_USE` "Chi nhánh còn hàng trong kho…"). Move the stock out first.

### 8.22 Order confirmation emails

- When: a `COD` order right after it is created; a `VNPAY` order when VNPay reports the payment as successful (IPN or return URL, whichever records it first, §8.15). Not for VietQR orders, and not for an order that is already cancelled when the money arrives.
- Two emails per order, **at most once** (the server sets `confirmMailAt` atomically before sending; repeated IPN / return calls send nothing):
  - to `customer.email`: subject `[LBX HOBBY] Đặt hàng thành công #{code}`, with the items, subtotal / discount / shipping / total, payment method and status (for VNPay the amount received; for a deposit order the amount still due), and the delivery address or pickup store.
  - to the shop: subject `[LBX HOBBY] Đơn hàng mới #{code} · {total}₫`, with the same summary plus the customer's name, phone and email and the note. The address is env `SHOP_EMAIL`, falling back to `SMTP_USER`; with neither set this email is skipped.
- Sent after the order is saved, in the background: a failed send is logged on the server and never fails or delays the order, the IPN or the return URL. Without SMTP (`SMTP_HOST` empty) the email is only logged to the console (dev).

### 8.23 Returns and exchanges
Policy shown in the footer ("Chính sách đổi trả") and on the product page ("Đổi trả miễn phí trong 30 ngày").
- Who: whoever can read the order (§6.5 access rule): the owner, or a guest with the access key / a lookup key.
- When: the order is `DELIVERED` and `now ≤ deliveredAt + RETURN_WINDOW_DAYS` (env, default 30). Orders delivered before `deliveredAt` existed use the time of their `DELIVERED` log line, else `updatedAt`. Otherwise `422 RETURN_NOT_ALLOWED` ("Đơn hàng chưa giao xong, chưa thể đổi trả." / "Đơn hàng đã quá hạn đổi trả {n} ngày.").
- What: per sku, `qty ≤ bought − Σ qty in the order's requests that are not REJECTED`. One open request (`REQUESTED`, `APPROVED`, `RECEIVED`) per order at a time (`409 CONFLICT`).
- Status machine (staff, §7.4):
  ```
  REQUESTED → APPROVED → RECEIVED → COMPLETED
  REQUESTED → REJECTED   (note required; the qty becomes returnable again)
  ```
  Anything else is `409 INVALID_TRANSITION`. Each step appends to the request log and to the order log (`Đổi trả {code}: {label}` + ` · {note}`) by the staff member.
- `RECEIVED` with `restock` (default `true`): in one transaction, `stock += qty`, `sold −= qty` (≥ 0) at the default branch, with `IN / RETURN` moves (slip `TH{seq}`, note `Đổi trả {code} · đơn {orderCode}`, `orderCode`). `restock: false` (goods damaged) changes no stock.
- `COMPLETED`:
  - `REFUND`: writes a `REFUND` `SUCCESS` payment transaction (`source MANUAL`, method `BANK`, note `Đổi trả {code}`) for `refundAmount` (§8.19). `order.paid` does not change: the order stays delivered and paid; refunds show in the order's transactions.
  - `EXCHANGE`: the replacement units leave stock like a sale (`OUT / SALE` moves, slip `XK{seq}`, note `Đổi hàng {code} · đơn {orderCode}`).
- Returns never change `order.ship`.

### 8.24 Paying the rest of a deposit order
- `remaining` (§2.3) is what the customer still owes: `total − depositDue` while `DEPOSITED`, `total` while `UNPAID`, `0` once `PAID`, `REFUNDED` or `CANCELLED`.
- While an order is `DEPOSITED` and not cancelled, the customer can pay `remaining` online at any time (usually after the "Hàng đặt trước đã về" notice, §8.20): by VNPay through `POST /orders/:code/vnpay` (whatever the original method), or by VietQR when the order is a `VIETQR` order (`paymentInfo.vietqr.amount = remaining`, the webhook already accepts it, §6.7). Each VNPay URL opens a `PENDING` `REMAINDER` transaction (§8.19).
- A successful payment of `remaining` makes the order `PAID` and writes a `REMAINDER` transaction. Staff can still collect it in person (`DEPOSITED → PAID`, §7.4), and `COD_AUTO_PAID` still applies on delivery.
- The storefront shows the button "Thanh toán phần còn lại {remaining}₫" on the success page, the account order page and the guest lookup page whenever `paid = DEPOSITED`, `remaining > 0` and the order is not cancelled.

### 8.25 Who can review
- Reviewing needs a customer account (`401 UNAUTHENTICATED` otherwise).
- The customer must have an order they own (§6.6 ownership: `customerId` or the account email) that is `DELIVERED` and contains the product's sku; otherwise `403 REVIEW_NOT_ALLOWED`. Guests who checked out without an account register with the same email, and their orders count.
- One review per customer per product (`409 CONFLICT`). Staff can hide or delete it as before (§7.10); a deleted review can be written again.
- New reviews are `verified: true` with the qualifying `orderCode`. The storefront shows "Đã mua hàng" next to verified reviews.

---

## 9. Frontend integration map

Use this to replace the mock store actions one by one. The context interfaces stay the same.

### 9.1 `client/lib/store.tsx` (`useShop()`)

| Store member | Endpoint |
|---|---|
| `ready` | becomes `true` after the initial `POST /auth/refresh` attempt |
| `login(email, pw)` → error string or null | `POST /auth/login`. Return `ApiError.message` on failure |
| `register(u)` | `POST /auth/register` |
| `loginWithGoogle(idToken)` (token from `lib/firebase.ts`) | `POST /auth/google` |
| `hasPassword()`, `changePassword(current, next)` (page `/tai-khoan/doi-mat-khau`) | `GET /me` (`hasPassword`), `PATCH /me/password` |
| `requestPasswordReset(email)`, `verifyResetCode(email, code)`, `resetPassword(email, resetToken, pw)` (page `/quen-mat-khau`) | `POST /auth/forgot-password`, `POST /auth/verify-reset-code`, `POST /auth/reset-password` |
| `logout()` | `POST /auth/logout` |
| `user` | from login, refresh or `GET /me` |
| `cart`, `addToCart`, `setQty`, `removeFromCart`, `clearCart`, `drawerOpen` | stay local (localStorage). Refresh line data with `GET /products?skus=…` |
| `stockOf(sku)` | `available` from the product payloads |
| `orders` | `GET /me/orders` |
| `findOrder(code)` | `GET /me/orders/:code`, or `GET /orders/:code?key=` for guests (store the `accessKey` from `POST /orders` in localStorage keyed by code) |
| `placeOrder(o)` | `POST /orders` (the checkout page first calls `POST /checkout/quote`). For `VNPAY` the checkout then sends the browser to `paymentInfo.vnpay.payUrl` |
| `payVnpay(code)` | `POST /orders/:code/vnpay` (with the stored `accessKey`) |
| `confirmVnpay(query)` (success page, when VNPay sends the customer back with `?vnp_…`) | `GET /orders/vnpay-return` |
| `cancelOrder(code, reason)` | `POST /me/orders/:code/cancel` |
| `lookupOrder(code, contact)` (page `/tra-cuu-don-hang`, menu "Kiểm tra đơn hàng") | `POST /orders/lookup`; the returned lookup key is saved in `lbx-order-keys` like an access key |
| `rememberOrderKeys(keys)` (`ChatBot`, when `/chat` returns `orderKeys` after a code + contact match) | none, merges into `lbx-order-keys` |
| `payVnpay(code)` for the rest of a deposit order | `POST /orders/:code/vnpay` (§8.24) |
| `orderReturns(code)`, `requestReturn(code, input)` (account order page and lookup page) | `GET` / `POST /orders/:code/returns` (with the stored key when there is one) |
| `reviewEligibility(slug)` (product page review form) | `GET /products/:slug/reviews/eligibility` |
| `wishlist`, `toggleWish` | `GET /me/wishlist`, `PUT` / `DELETE /me/wishlist/:sku` (localStorage when logged out) |
| `reviews`, `addReview` | `GET` / `POST /products/:slug/reviews` |
| `lib/catalog.ts` (`productsIn`, `getProduct`, `related`, `samePriceRange`, `publishedPosts`) | `GET /products`, `/products/:slug`, `/related`, `/similar-price`, `/posts`. These can move into Server Components with `fetch(..., { next: { revalidate: 60 } })` |
| `checkPromo()` in checkout | `POST /checkout/quote` |
| `ChatBot` | `POST /chat` (keeps `conversationId` between turns) |

### 9.2 `admin/lib/store.tsx` (`useAdmin()`)

| Store member | Endpoint |
|---|---|
| `login`, `logout`, `user`, `ready` | `/admin/auth/*`, `GET /admin/me` |
| `can(page)` | `user.pages.includes(page)` from `/admin/me`. The server enforces it anyway |
| `theme`, `toggleTheme` | stay local (localStorage `lbx-adm-theme`) |
| `audit()` | **remove the calls**, because the server writes the log |
| `auditLog` | `GET /admin/audit-logs` |
| `chatbotCall(fn)` (page `/chatbot`) | `/admin/chatbot/*` (§7.17): settings, stats, conversations, knowledge, documents, sync, kill switch, security events (tab "Bảo mật") |
| `orders`, `updateOrder(code, patch, msg)` | `GET /admin/orders`. `patch.ship` → `/status` or `/cancel`. `patch.paid` → `/payment`. A message alone → `/notes` |
| `products`, `setProducts` | `GET /admin/products`, `POST`, `PATCH`, `bulk-status`, `bulk-delete` |
| `categories`, `setCategories` | `/admin/categories` CRUD |
| `moves`, `setMoves` + import/adjust in `kho-hang` | `GET /admin/stock-moves`, `POST /admin/stock/imports`, `POST /admin/stock/adjustments`, `GET /admin/inventory` |
| `suppliers`, `setSuppliers` | `/admin/suppliers` CRUD |
| `reviews`, `setReviews` | `/admin/reviews` |
| `promos`, `setPromos` | `/admin/promos` |
| `posts`, `setPosts` | `/admin/posts` |
| `stores`, `setStores` | `/admin/stores` |
| `staff`, `setStaff` | `/admin/staff`, `PATCH /admin/me` for the profile page |
| `reset()` | remove (demo only) |
| customers page (computed from `orders`) | `GET /admin/customers` |
| dashboard and notification bell (computed) | `GET /admin/dashboard`, `GET /admin/notifications` |
| `askAssistant(messages)` | `POST /admin/assistant` → `{ reply, blocks }` (rendered by `components/AssistantBlocks.tsx`) |
| CSV export (`downloadCSV`) | `GET /admin/orders/export` via `download()` in `lib/api.ts` |
| `branches` (branch pickers on `kho-hang`, `ton-chi-nhanh`, `dat-truoc`) | `GET /admin/branches` |
| `importStock`, `stocktake` with `storeId` | §7.7 |
| page `/thanh-toan`: `listPayments`, `getOrderPayments`, `collectPayment`, `refundPayment`, `reconcilePayment`, `loadReconciliation`, `listWebhookLogs` | §7.18 |
| page `/dat-truoc`: `listPreorders`, `getPreorder`, `savePreorder`, `setPreorderStatus`, `receivePreorder`, `notifyPreorder`, `confirmPreorderDeposit`, `cancelPreorderOrder`, `completePreorder`, `cancelPreorder` | §7.19 |
| page `/ton-chi-nhanh`: `loadBranchStock`, `transferStock`, `listTransfers`, `exportStock` | §7.20 |
| order page `/don-hang/[code]` card "Đổi trả": `loadReturns(orderCode)`, `setReturnStatus(code, input)` | `GET /admin/returns?orderCode=`, `POST /admin/returns/:code/status` (§7.4) |

Recommended approach: keep the `Setter<T>` style for local optimistic updates, but have each page call a named async action (e.g. `saveProduct(input)`) that calls the API and then refetches or patches local state. Add these actions to the `Admin` interface. Don't send whole collections back to the server.

---

## 10. MongoDB notes

Suggested indexes:

| Collection | Indexes |
|---|---|
| `products` | `{sku:1}` unique, `{slug:1}` unique, `{category:1,status:1}`, `{status:1,featured:1}`, `{status:1,isNew:1}`, text/accent-folded `{searchText:1}` (store a lowercased, accent-stripped `searchText` = name + brand + sku). Search (`q`, and the chat bot tools) is a substring match; from 4 characters on it also ignores spaces and hyphens from the start of a word (`ao bing` = `aobing`) |
| `categories` | `{slug:1}` unique, `{parent:1}` |
| `orders` | `{code:1}` unique, `{createdAt:-1}`, `{ship:1,createdAt:-1}`, `{"customer.phone":1}`, `{"customer.email":1}`, `{"customer.customerId":1}`, `{"items.sku":1}` |
| `customers` | `{email:1}` unique |
| `reviews` | `{sku:1,status:1,createdAt:-1}` |
| `promos` | `{code:1}` unique |
| `posts` | `{slug:1}` unique, `{status:1,publishAt:-1}` |
| `stock_moves` | `{sku:1,createdAt:-1}`, `{slip:1}`, `{supplierId:1}` |
| `staff` | `{email:1}` unique |
| `audit_logs` | `{t:-1}`, `{action:1,t:-1}` |
| `refresh_tokens` | `{tokenHash:1}` unique, `{expiresAt:1}` TTL |
| `counters` | `_id` = `order` / `PN` / `XK` / `TH` / `KK` / `NCC` / `GD` / `DT` / `CK` / `XH` |
| `payment_transactions` | `{code:1}` unique, `{orderCode:1,createdAt:-1}`, `{status:1,createdAt:-1}`, `{ref:1}` |
| `payment_webhook_logs` | `{createdAt:-1}`, `{orderCode:1}`, `{createdAt:1}` TTL 365 days |
| `preorder_campaigns` | `{code:1}` unique, `{sku:1,status:1}` |
| `branch_stocks` | `{sku:1,storeId:1}` unique, `{storeId:1}` |
| `chat_tool_logs` | `{createdAt:-1}`, `{tool:1,createdAt:-1}`, `{conversationId:1}`, TTL 90 days on `createdAt` |
| `stock_transfers` | `{slip:1}` unique, `{createdAt:-1}` |

Seeding: port the mock data from `admin/lib/data.ts` (it is the superset) into a `seed` script, convert the enum labels to the codes in §1.5, and hash `admin123` / `12345678` for the demo accounts.

Suggested backend layout (Express or Fastify):
```
src/
  config/        env (zod-validated), db connection
  models/        mongoose schemas (§2)
  middleware/    auth (customer/staff), requirePage, requireRole, validate, errorHandler, rateLimit
  routes/        public/*.ts, me/*.ts, admin/*.ts, webhooks.ts
  services/      order.service (status machine, stock), promo.service, inventory.service, audit.service, counter.service
  utils/         slugify (same as client/lib/format.ts), money, dates
```

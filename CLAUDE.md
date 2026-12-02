# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

LBX HOBBY is a Vietnamese hobby and model-kit e-commerce site (Gunpla, Metal Build…). The repo holds **two completely independent Next.js 16 apps**, an independent Express backend, and the API contract between them:

| Path | What | Port | Detailed guide |
|---|---|---|---|
| `client/` | customer storefront | 3000 | [client/CLAUDE.md](client/CLAUDE.md) |
| `admin/` | staff admin dashboard | 3001 | [admin/CLAUDE.md](admin/CLAUDE.md) |
| `server/` | Node.js + Express 5 + MongoDB (Mongoose) REST API, plain JS ES modules | 4000 | [server/README.md](server/README.md) |
| `API.md` | REST API spec that `server/` implements and both apps call | — | [API.md](API.md) |

**Before working inside an app, read that app's `CLAUDE.md`.** It covers structure, conventions, UI rules and verification steps.

## Ground rules

- **The apps are fully separate.** Each has its own `package.json`, lockfile, `node_modules`, `.env`, design-token copy (`app/theme.css`) and data module (`lib/data.ts`). There are no workspaces and no shared package. Never import across `client/`, `admin/` and `server/`. If several need a change, such as a domain type, a token, a format helper or the role matrix, make it in each on purpose.
- **The backend in `server/` implements all of `API.md`**:
  - customer and staff auth (JWT + rotating refresh cookies), `/me` (+ wishlist)
  - catalog, reviews, posts and stores
  - checkout and orders (status machine, stock, VietQR webhook)
  - every `/admin/*` endpoint, including the dashboard, notifications, customers, the printable invoice and owner impersonation (`/admin/auth/impersonate`, audited as "Staff (qua Owner)") Order and stock writes go through `withTransaction()` (`server/src/utils/transaction.js`), which needs a MongoDB replica set to be atomic.
- **Both frontends run entirely on the server**: there is no mock data left in either `lib/data.ts`. They need the backend and MongoDB running, plus `npm run seed` once for demo data. See each app's CLAUDE.md.
- **Server layout is MVC by feature:** `server/src/modules/<feature>/` holds `*.model.js`, `*.validation.js` (zod), `*.service.js` (business logic, no req/res), `*.controller.js` and `*.routes.js` (with `@openapi` comments for Swagger). Throw `ApiError(code)` for errors, use `utils/response.js` for envelopes, and call `audit()` on every successful admin mutation. `server/src/constants/roles.js` must match `ROLES` in `admin/lib/data.ts`.
- **`API.md` is the contract.** Any feature that needs server data must update `API.md` first: endpoint, models, permissions (§4), errors (§5), business rules (§8) and the integration map (§9). Then implement against mock data in that shape. Storefront endpoints are `/…` and `/me/…`. Admin endpoints are `/admin/…`.
- When integrating, keep each store's context interface (`Shop`, `Admin`) stable, so pages don't change.
- Preserve the existing UI design and behaviour. Use the design tokens, never ad-hoc colors.
- **Next.js 16 has breaking changes** compared with older versions (see each app's `AGENTS.md`, which `next dev` regenerates). Read `node_modules/next/dist/docs/` inside the app before using unfamiliar Next APIs.

## Commands

Root `package.json` is only a convenience runner. It has no dependencies.

```bash
npm run install:all    # npm install in client/, admin/ and server/
npm run dev            # all three in parallel (scripts/dev.mjs, prefixed logs)
npm run dev:client     # storefront only (:3000)
npm run dev:admin      # admin only (:3001)
npm run dev:server     # API only (:4000, nodemon). Needs MongoDB and server/.env
npm run seed           # wipe and reseed the server DB with demo data
npm run test:server    # node:test + supertest
npm run build          # build client, then admin
npm run typecheck      # tsc --noEmit in both frontends
```

Inside a frontend folder, use `npm run dev | build | start | typecheck`. The frontends have no test suite or linter, so `npm run build` passing in both is the minimum check. For `server/`, `npm test` must pass. Swagger UI is at `http://localhost:4000/api-docs`.

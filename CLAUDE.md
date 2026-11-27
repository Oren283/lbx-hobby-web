# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

LBX HOBBY is a Vietnamese hobby and model-kit e-commerce site (Gunpla, Metal Build…). The repo holds **two completely independent Next.js 16 apps** plus the API contract for a future backend:

| Path | What | Port | Detailed guide |
|---|---|---|---|
| `client/` | customer storefront | 3000 | [client/CLAUDE.md](client/CLAUDE.md) |
| `admin/` | staff admin dashboard | 3001 | [admin/CLAUDE.md](admin/CLAUDE.md) |
| `API.md` | REST API spec for the Node.js + MongoDB backend that both apps will call | — | [API.md](API.md) |

**Before working inside an app, read that app's `CLAUDE.md`.** It covers structure, conventions, UI rules and verification steps.

## Ground rules

- **The apps are fully separate.** Each has its own `package.json`, lockfile, `node_modules`, `.env`, design-token copy (`app/theme.css`) and data module (`lib/data.ts`). There are no workspaces and no shared package. Never import across `client/` and `admin/`. If both need a change, such as a domain type, a token or a format helper, make it in both on purpose.
- **There is no backend yet**, and the user will build it separately (Node.js + MongoDB). Don't create backend code in this repo unless asked. Both apps run on mock data plus localStorage (`lib/store.tsx`) and ship an unused HTTP client (`lib/api.ts`) that targets `NEXT_PUBLIC_API_URL`.
- **`API.md` is the contract.** Any feature that needs server data must update `API.md` first: endpoint, models, permissions (§4), errors (§5), business rules (§8) and the integration map (§9). Then implement against mock data in that shape. Storefront endpoints are `/…` and `/me/…`. Admin endpoints are `/admin/…`.
- When integrating, keep each store's context interface (`Shop`, `Admin`) stable, so pages don't change.
- Preserve the existing UI design and behaviour. Use the design tokens, never ad-hoc colors.
- **Next.js 16 has breaking changes** compared with older versions (see each app's `AGENTS.md`, which `next dev` regenerates). Read `node_modules/next/dist/docs/` inside the app before using unfamiliar Next APIs.

## Commands

Root `package.json` is only a convenience runner. It has no dependencies.

```bash
npm run install:all    # npm install in client/ and admin/
npm run dev            # both apps in parallel (scripts/dev.mjs, prefixed logs)
npm run dev:client     # storefront only (:3000)
npm run dev:admin      # admin only (:3001)
npm run build          # build client, then admin
npm run typecheck      # tsc --noEmit in both
```

Inside an app folder, use `npm run dev | build | start | typecheck`. There is no test suite or linter. `npm run build` passing in both apps is the minimum check.

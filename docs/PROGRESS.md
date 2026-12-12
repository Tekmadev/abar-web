# Progress

Newest phase first. Each entry says what shipped, what changed from the plan, and known issues.

## W1. Database, security and shared package (branch `phase/W1-database`)

### Shipped

- **Migrations** (`supabase/migrations/20261212040000` to `040600`): all 38 tables of plan section 7 plus the `current_consents` view, 30 enums, indexes for every foreign key and hot query, and triggers for `updated_at`, the points balance, the daily order number, order status rules and history, the live-menu guard, tag confirmation, one default variant per item, at least one owner per restaurant, the offer audit log and append-only tables.
- **Security:** RLS on every table with default deny and explicit column grants; `private.is_member()` and `private.has_feature()`; secrets (PIN, device and printer hashes) never granted to clients; staff and devices have no table access; composite foreign keys keep rows inside their restaurant.
- **Public functions:** `get_restaurant_profile(slug)` and `get_published_menu(slug)`, the only things `anon` can call. Confirmed tags only, with `allergens_unconfirmed` per item so diners see "Ask staff".
- **pgTAP:** 8 files and 371 checks: privileges, a visibility matrix over 36 tables for owners, a manager, another restaurant's owner, a guest and a stranger, and allowed and denied writes for every area.
- **Seed:** five fictional demo restaurants in the canvas themes. Bella Casa has a full menu (26 items, 8 sections, variants, 6 modifier groups including a free topping, confirmed and unconfirmed tags, a weekday lunch window), plus tables, QR codes, offers, automations, an owner, a manager, staff, three guests with rewards, points and consent history, and two orders.
- **Shared package 0.1.0:** generated database types (`/db`), Zod schemas for every JSON column and payload (`/schemas`), and business rules with tests (`/rules`: cart pricing, modifier validation, reward validity, reward codes, order status, opening hours), constants, and copy for tags, badges, cart issues and redemption results. `pnpm db:types` regenerates the types; CI checks them.
- **Docs:** `docs/DATA_MODEL.md` with the security model, an ER diagram and a generated reference of every table, column, index, trigger and policy.

### Measured

- Shared package: 397 tests, statements 99.8%, branches 97.3%. Web app: 146 tests, unchanged.
- pgTAP: 371 checks pass on a local Postgres 17 with a Supabase stand-in (Q28); CI runs them on the real stack.

### Changed from the plan

- Added `restaurants.hours` (Q22). Paused restaurants stay visible (Q23). Daily numbers restart at 1 (Q24).
- The job that applies migrations to `abar-dev` (`.github/workflows/db-deploy-dev.yml`) and the "Migration rules" CI check landed just after W1 merged. The job applies migrations only, not the seed (Q10, Q29).
- Creating restaurants, publishing menus, placing orders, redeeming, claiming and consent changes are server functions in their own phases; W1 only makes sure clients cannot do them directly (DATA_MODEL, Deferred).

### Known issues

- Deleting a guest or a restaurant is blocked by the append-only tables until the privacy admin functions exist (Q25).
- Migrations reach `abar-dev` only once the `abar-dev` GitHub environment and its `SUPABASE_ACCESS_TOKEN` secret are set up (RUNBOOK, Supabase). Until the first green deploy run, `abar-dev` has none of the W1 schema.

## W0. Foundations (branch `phase/W0-foundations`)

### Shipped

- **Monorepo:** pnpm 12 workspaces and Turborepo. `apps/web` (Next.js 16.5, React 19.3, TypeScript strict), `packages/shared`, `packages/config` (ESLint 10 flat config, TypeScript and Prettier presets). Commitlint and Husky hooks (lint-staged on commit, Conventional Commits on the message).
- **Shared package `@tekmadev/abar-shared` 0.0.2:** tokens (colors, type, spacing, radius, motion) emitted as TypeScript, CSS variables and JSON; the theme engine and 5 demo themes plus the Abar theme; the English copy module with `t()` and `tPlural()`; the NANP phone helpers; `hasFeature`. ESM with subpath exports, no DOM or React Native imports. 232 tests, 100% coverage.
- **Web app:** env validated at build time; host routing in `proxy.ts` for the diner, dashboard and orders areas (path prefixes in development and previews, one-hop 308 redirects between hosts); Tailwind 4 theme from the tokens; Nunito and Inter through `next/font`; placeholder pages for all three areas; not-found and error pages; a health route; app icons drawn from tokens; security headers.
- **Opening-soon page:** abar.food shows a single on-brand page (a steaming cloche, what Abar is, and a line for restaurants) until launch; previews keep the full app. `ABAR_PRELAUNCH=0` in Vercel production is the launch switch.
- **Base UI kit** with every state: buttons and icon buttons, text, search, phone and one-time-code inputs with labels, hints and errors, checkbox, toggle, chips, tags, cards, sheet, modal, toast with undo, banners, status icons, skeletons, spinner, progress, stepper and empty state. A dev-only gallery at `/dev/components` shows every component in the Abar theme and the 5 demo themes.
- **Observability:** Sentry (server, edge and client; the client SDK loads only when a DSN is set) and PostHog (loads after the page is idle, no autocapture or session replay, Do Not Track respected). One event so far, documented in `docs/ANALYTICS.md`.
- **Supabase:** CLI config, the first (empty) migration, a seed file, a baseline pgTAP test (Postgres 17, RLS on every public table, anon cannot create objects), and a `health` Edge Function with Deno tests.
- **CI (GitHub Actions):** gitleaks on every PR and weekly on the full history, commitlint, typecheck, lint (ESLint, publint, token-only style check, Prettier), unit tests with coverage thresholds, pgTAP against a local database, Edge Function format, lint, typecheck and tests, Playwright with axe in 4 browsers and sizes, and Lighthouse CI on diner pages. A tag workflow publishes the shared package to GitHub Packages.
- **Docs:** `CLAUDE.md`, this file, open questions, architecture, runbook, analytics, and skeletons for the data model, AI and compliance docs. `.env.example`.

### Measured

- Unit tests: 146 in the web app (statements 96.9%, branches 96.6%), 232 in the shared package (100%).
- End-to-end: 120 tests across iPhone 13 (WebKit), Galaxy S8 (Chromium), 1024 px Safari and 1280 px Chrome; axe clean on every page, every gallery theme and the open sheet and modal.
- Lighthouse (mobile, simulated throttling) on `/r/bella-casa`, `/` and `/opening-soon`: performance 100, accessibility 100, best practices 100, LCP about 0.76 s, CLS 0.
- JavaScript on diner pages and the opening-soon page: 149.5 KB gzipped (Lighthouse script transfer size, the number CI checks) against the 170 KB budget.

### Changed from the plan

- E2E and Lighthouse run against a local production build in CI, not against the Vercel preview (Q11).
- Supabase: no Docker on the build machine, so database tests run in CI only; the existing "Abar" project (ca-central-1) is used as `abar-dev` (Q10).
- The full build plan stays in the project files; `docs/BUILD_PLAN.md` is an index (Q9).
- `@tekmadev/abar-shared@0.0.1` was published from the W0 branch (tag `shared-v0.0.1`) once CI was green, before the merge, so the app could start. Later versions are tagged on `main`.
- The Vercel project could not be created from the build session (no permission); Shajeed created it and set the root directory and domains (Q20, Q21).
- Added at Shajeed's request: the opening-soon page for abar.food. Added at the app thread's request: shared copy for the app's design system and the shared phone helpers (shared 0.0.2, tagged on `main` after the merge).
- After W0, at Shajeed's request: the approved Abar logo (the Table sun) replaced the placeholder brand tile, the app icons drawn from tokens and the cloche on the opening-soon page. The web now has the logo, the favicon, Apple and home screen icons, a web app manifest, the social card image, a `BrandLoader`, and the loader as the opening-soon art.

### Known issues

- A restaurant link with an impossible slug (for example `/r/Bad_Slug`) shows the not-found page with `noindex` but answers HTTP 200, because the page streams (Q15).
- Resolved 2026-12-12: the Supabase CLI on the build machine is signed in; linking is not needed (Q10).

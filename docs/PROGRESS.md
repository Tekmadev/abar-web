# Progress

Newest phase first. Each entry says what shipped, what changed from the plan, and known issues.

## Restaurant pre-sign-up form, between W1 and W2 (branch `feat/restaurant-pre-signup`)

A form on the opening-soon page where restaurants ask for an invitation. It ships switched off (`ABAR_LEAD_FORM`), and nothing is collected until the steps in RUNBOOK, "Restaurant lead form", are done. `abar-prod` will be on Supabase's free plan and Vercel stays on Hobby until paying restaurants exist (Q30, Q34), so the branch also adds free-plan safeguards (below).

### Shipped

- **Database** (`20261212200000_restaurant_leads.sql`): `restaurant_leads` with proof of consent (wording version, SHA-256 of the exact text shown, time, page) and `lead_submission_attempts` (HMACs of IP addresses only). Clients have no access, and the service role gets only what `submit_restaurant_lead()`, `mark_restaurant_lead_notified()` and `lead_keep_alive()` need: it cannot read leads. Limits per IP (5 in 10 minutes, 20 a day) and overall (500 attempts or 200 leads a day). pgTAP: `080_restaurant_leads.test.sql`.
- **Shared package 0.1.1:** `LEAD_LOCALES` and `LEAD_LIMITS` (checked against the migration), `RestaurantLeadInput` (`/schemas`), the consent wording with its hash (`/consent`, pure-JS SHA-256 so web and app hash alike), `BUSINESS_DETAILS` (`/business`, all `null` until Shajeed provides them), and copy for the form, the notification email and the privacy notice.
- **Web:** the form (`components/leads`) with a server action that validates everything again, drops bots quietly (hidden field, fill time under 2.5 s), rate-limits by an HMAC of the IP (IPv6 by /64, read from `x-real-ip` on Vercel only) and stores the lead through PostgREST with the secret key in the `apikey` header. A notification email goes through Resend after the response (`after()`, idempotency key per lead). The form works without JavaScript: it posts to its own section (`#restaurants`), so the page comes back scrolled to the result, which sits at the top of the form, and the news box is a native checkbox that can be ticked before any script loads. With JavaScript it moves focus to the first field to fix or to the message. The form's code loads no copy catalogue, `tailwind-merge` or Radix: the page passes its strings in (`lib/leads/text.ts`), and the kit's inputs, button and banner have base versions without them (`components/ui/*-base.tsx`), which the kit components wrap; a test follows the form's imports to keep it that way.
- **Free-plan safeguards:** a daily Vercel cron job (`apps/web/vercel.json`, once a day as Hobby allows) calls `/api/cron/keep-alive`, which needs `Authorization: Bearer <CRON_SECRET>` (compared in constant time), answers 404 while the form is off, and otherwise runs `lead_keep_alive()` through PostgREST (200; 503 and a Sentry report when the database cannot be reached). The prelaunch routing lets the path through (the proxy never sees `/api/`, and the path is also an open path). When the database cannot be reached (no answer, a timeout, an HTTP 5xx such as 540), the action emails the whole lead to `ABAR_LEAD_NOTIFY_EMAIL` before answering, and shows the thank-you only if that email went out. The database's limits cannot run then, so that email has its own (`lib/leads/backup-limit.ts`: 5 per IP in 10 minutes, 20 an hour and 50 a day per server instance; past them, the rate-limit message and no email). The new-lead email now carries every detail the person gave and the consent proof (the backup copy), and the privacy notice says details are also emailed to the Abar team. `CRON_SECRET` is in the server env schema (32+ header-safe characters) and the build requires it with the form on.
- **Result states:** idle; success (the same reply for a new lead, a repeat email address, a suspected bot, and a lead kept by email while the database is unavailable); invalid (field errors, typed values kept); rate limited; error (store refused, or unreachable with no email sent; values kept); and, in the browser only, offline and network error.
- **Privacy notice** at `/privacy`, open before launch. It says the form uses the IP address against spam and keeps only a scrambled code made from it, usually deleted after two days and always within a month (the monthly admin pass in RUNBOOK backs the second promise). It says "being prepared" until the business details exist; previews and development show the draft with gaps marked.
- **Build guard:** with the switch on, the build stops and lists what is missing: the production Supabase URL (the `abar-dev` URL is refused), the secret key, the IP secret, the cron secret, all-or-none of the email settings, and each business detail.
- **Gallery:** "Restaurant lead form" with every state. `/dev/opening-soon` (dev pages only) is the opening-soon page with the form on and fictional business details, so E2E, axe and Lighthouse CI check the page as it will be; the CI Lighthouse build turns dev pages on for it. E2E specs cover the states, the form sent without JavaScript, the opening-soon page without the form, and `/privacy` (axe included).

### Measured

- Shared package: 492 tests, statements 99.8%, branches 97.4%. Web app: 308 tests, statements 98.3%, branches 96.7%. pgTAP: all 9 files pass on the local stand-in (Q28), 63 checks in the new file. With the free-plan safeguards: shared package 506 tests (statements 99.8%, branches 97.4%), web app 397 tests (statements 98.5%, branches 96.9%), pgTAP still 9 files with 70 checks in `080_restaurant_leads`. E2E: 156 tests pass in the 4 browsers and sizes against a local production build.
- Lighthouse script transfer size (the figure CI checks against 170 KB), `pnpm lhci` on local production builds: `/` and `/r/bella-casa` 152.7 KB; `/opening-soon` 154.1 KB with the form off and 161.4 KB with it on (`ABAR_LEAD_FORM=1` with fictional business details and placeholder keys, in a scratch copy); `/dev/opening-soon` 161.4 KB. The form's own code is a 7.3 KB chunk plus a 1.4 KB loader. Before the form's code dropped Radix, `tailwind-merge` and its copy of the catalogue, a review measured `/opening-soon` with the form on at 184.4 KB, over the budget. Performance and accessibility 100 on every page.
- A local production build with the form on and an unreachable store, posted to with `curl` and no JavaScript: invalid input comes back with messages and the typed values, a store failure with the error message and the values, and a filled hidden field with the thank-you and nothing sent.

### Changed from the plan

- Not in the build plan; agreed as a step before W2 (see `docs/BUILD_PLAN.md`).
- Server code reports errors with `reportServerError()` (Sentry's server SDK, flushed before the function ends) instead of the browser's `reportError()`.
- No analytics events: the form sends none (ANALYTICS).

### Known issues

- With the form on, `/opening-soon` is 8.6 KB under the 170 KB script budget. RUNBOOK step 7 runs `pnpm lhci` on the real build before the switch goes on; CI checks `/dev/opening-soon` on every pull request.
- The form's code must not import the copy catalogue: Turbopack would put a second copy in its chunk (about 4.5 KB gzipped). `lead-form-bundle.test.ts` fails if it does.
- Without JavaScript there is no offline message and no fill-time check.
- The IP codes in `lead_submission_attempts` are deleted only when someone sends the form, or by the monthly admin pass (Q32); a scheduled job would make it automatic.
- No automatic deletion after 24 months yet (Q32), no confirmation email or unsubscribe link (Q33), English only until the French step (Q36).
- Supabase does not promise that the keep-alive prevents pausing, and Vercel does not retry a failed cron run; a paused `abar-prod` is resumed by hand (RUNBOOK). Vercel calls Cron Jobs legacy (to be migrated to Schedules, Q30).
- The email copies of leads live in the `ABAR_LEAD_NOTIFY_EMAIL` mailbox; withdrawal, deletion and retention are by hand there too (RUNBOOK).
- The "not saved" email's limits live in each server instance's memory, so a new instance starts from zero. While the database is unreachable, the WAF rule and Resend's sending quota are the other bounds (Q37).
- E2E and Lighthouse ran locally (above), not against a Vercel preview.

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
- Resolved 2026-12-12: the `abar-dev` GitHub environment and its secret were set up, and the first deploy run (approved by Shajeed) applied the W1 migrations to `abar-dev`. Checked afterwards: 37 tables in `public`, all with RLS on, 91 policies, `anon` may read only `tags`, no seed. The Supabase advisor still flags `public.rls_auto_enable()` (made by the dashboard's automatic RLS setting) as callable by `anon` and signed-in users; the next database step revokes that.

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

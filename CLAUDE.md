# abar-web: rules for Claude Code

- Use the model and effort level set in the project's build instructions. Do not downgrade either.
- Read docs/BUILD_PLAN.md, docs/PROGRESS.md, docs/OPEN_QUESTIONS.md before working.
- One phase per branch: phase/W<n>-<name>. Draft PR early. Ready only when the Definition of Done is met.
- Quality over speed. Never skip, disable or weaken a test to get green.
- RLS on every table, default deny, pgTAP test for allowed and denied cases.
- Server computes prices, rules, rewards and points. Never trust the client.
- This repo is PUBLIC. No secrets, real phone numbers or real customer data anywhere in it. gitleaks must pass.
- Service role key only in server code. Dev keys only.
- Migrations are append-only after merge.
- Tokens only: no hard-coded colors, sizes or fonts. All strings from packages/shared/src/copy.
- Allergen data shown to diners only when owner-confirmed; otherwise "Ask staff".
- Claude API only from server code, with the model the build plan names for each feature (section 9).
- Commands: pnpm i | pnpm dev | pnpm typecheck | pnpm lint | pnpm test | pnpm test:db | pnpm e2e
- When unsure: write it in docs/OPEN_QUESTIONS.md, choose the safe reversible option, continue.

## Notes from building (keep these current)

- Toolchain: Node 26 (`.nvmrc`), pnpm 12 (`packageManager`), Turborepo. `pnpm-workspace.yaml` blocks dependency install scripts except the ones in `allowBuilds`, and refuses packages published less than a day ago.
- Next.js 16 is newer than most training data. Before using an API you are not sure of, read the docs bundled in `apps/web/node_modules/next/dist/docs/`. In this repo: `proxy.ts` (not middleware), `cacheComponents` on (runtime APIs such as `params`, `cookies` and `headers` go inside `<Suspense>`), error boundaries receive `{ error, retry }`, and `next typegen` provides the global `PageProps` and `LayoutProps` types.
- Host routing lives in `apps/web/proxy.ts` and `apps/web/lib/routing/`. Areas: diner (`abar.food`), dashboard (`dashboard.`), orders (`orders.`). In development and on previews the same areas are reachable by path (`/r/...`, `/dashboard`, `/orders`).
- Styling: Tailwind 4 theme built from `@tekmadev/abar-shared/tokens.css`. `pnpm lint:styles` fails on hard-coded colors and sizes; a genuine exception needs an `allow-hardcoded-style: <reason>` comment.
- UI kit: `apps/web/components/ui`. Every component has all its states in the gallery at `/dev/components`. The gallery only exists in development and on preview deploys; a production build serves it only with `ABAR_ENABLE_DEV_PAGES=1` at build time (the e2e build sets it).
- Before launch, production (abar.food) shows only `app/opening-soon` (`lib/routing/prelaunch.ts`); previews and development show the real app. `ABAR_PRELAUNCH=0` in Vercel production is the launch switch.
- Diner pages have a 170 KB gzipped JS budget (Lighthouse CI enforces it). Keep zod and heavy UI out of the client: public env is read without zod and validated at build time in `next.config.ts`; the toast viewport and error views load on demand.
- Copy: `t('key', vars)` for plain strings; counted phrases are `{ one, other }` objects read with `tPlural('key', count)`. Bengali text gets `lang="bn"`.
- Analytics: add an event to `apps/web/lib/analytics/events.ts` and `docs/ANALYTICS.md` in the same PR. Never put names, phone numbers, emails or typed text in event properties.
- Errors go to Sentry through `reportError()` in the browser and `reportServerError(error, area)` in server code (it flushes before the function ends). Sentry and PostHog load only when their env vars are set.
- Restaurant lead form: off unless `ABAR_LEAD_FORM=1`; `lib/env/lead-form.ts` stops the build while the Supabase URL (`https://<project ref>.supabase.co`, nothing after it), secrets or business details are missing. `packages/shared/src/business.ts` holds the details Tekmadev Innovations Inc. publishes; tests and fixtures use fictional ones. Leads are real personal data: never in tests, fixtures, seeds, screenshots or logs (nor in issues, pull requests or chats). They live in the one hosted Supabase project (below). The Supabase secret key goes only in the `apikey` header, from server code. Each new lead gets one confirmation email (`lib/leads/confirmation-email.ts`), which never repeats what the person typed; emails to the Abar team are optional and off for now (`ABAR_LEAD_NOTIFY_EMAIL`).
- One hosted Supabase project (Q45): the project named "Abar" (`abar-dev` in the docs, the deploy job and its GitHub environment) is used for development and holds the real restaurant leads once the form is on. Migrations reach it only through `.github/workflows/db-deploy-dev.yml` after merge, with Shajeed approving each run; the job only applies migrations (`scripts/db-deploy-workflow.test.mjs`). Never run `supabase db reset`, `seed.sql`, pgTAP or any other test against it, and never point `pnpm test:db` or `pnpm db:types` at it: they run locally and in CI only. Build sessions read only lead counts there (`select count(*) from public.restaurant_leads`, or the counts by source in RUNBOOK, "Reading leads"), never lead details, unless Shajeed asks. Its secret keys, database password and connection string never enter a build session. Rules in RUNBOOK, "Rules for the hosted project".
- Legal pages: `/privacy` and `/terms` decide what to show in one place (`lib/legal/page-view.ts`). The public site publishes them while the lead form or `ABAR_LEGAL_PAGES` is on (set at go-live, never removed, so they stay up when the form goes off); previews and development always show them, and the opening-soon page links to them wherever they are published. Their versions are `LEGAL_VERSIONS` (shared `legal.ts`), covering the text with the business details filled in: change either only with a new version, "Last updated" date and `LEGAL_TEXT_SHA256` line (`legal.test.ts` checks). CI (`scripts/check-versioned-text.mjs`) refuses new consent wording under a merged version, and the same for legal text once `LEGAL_VERSIONS_IN_USE` is set.
- Component tests run in jsdom with a `ResizeObserver` stub (`apps/web/test/setup.ts`), which Radix needs.
- Database: migrations in `supabase/migrations`, documented in `docs/DATA_MODEL.md` (regenerate its reference part with `supabase/scripts/data-model-reference.sql`). New tables get RLS, explicit grants (default privileges are revoked) and pgTAP tests for allowed and denied cases, including a row in `020_rls_visibility.test.sql`. Child rows carry `restaurant_id` with composite foreign keys.
- pgTAP files start with `\ir helpers.psql` for the shared fictional world and `tests.authenticate_as(...)`. After a migration change run `pnpm db:types` (needs the local stack or `ABAR_TYPES_DB_URL`) and commit the generated types; CI fails if they differ.
- Shared constants that the database also holds (tag codes, badges, code alphabet, features, order transitions) are checked by `packages/shared/src/db/schema-sync.test.ts`. Change both together.
- Edge Functions: Deno 2 in `supabase/functions`, formatted by `deno fmt` (Prettier skips them). Keep handlers in `handler.ts` and test them with `deno test`.
- E2E locally: `ABAR_ENABLE_DEV_PAGES=1 pnpm --filter @abar/web build`, then `pnpm --filter @abar/web e2e`. A Safari keyboard user moves to links with Option+Tab, so tests use `Alt+Tab` on WebKit.
- Brand: the Abar logo kit (the Table sun) is in `apps/web/public/brand`, plus `favicon.ico`, `icon.svg` and `apple-icon.png` in `apps/web/app`. Show it only through `AbarLogo`, `BrandLoader` and `TableSunArt` (`components/brand`); never redraw the mark or retype "abar". `lib/brand/assets.test.ts` checks each file's size and colours against the tokens.

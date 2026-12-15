# Architecture

How the web app, the shared package and Supabase fit together. Grows with each phase.

## Overview

```mermaid
flowchart LR
  diner[Diner phone browser] -->|abar.food| web
  owner[Owner browser] -->|dashboard.abar.food| web
  tablet[Orders tablet] -->|orders.abar.food| web
  app[React Native app] --> supa
  web[Next.js app on Vercel<br/>apps/web] --> supa[(Supabase<br/>Postgres + RLS, Auth,<br/>Realtime, Storage)]
  supa --> fns[Edge Functions<br/>supabase/functions]
  fns --> claude[Claude API]
  web --> sentry[Sentry]
  web --> posthog[PostHog]
  shared[["@tekmadev/abar-shared<br/>tokens, theme, copy, rules"]] -.-> web
  shared -.-> app
  shared -.-> fns
```

The database is the security boundary. Row Level Security is on for every table, default deny, and the browser and the app only ever use the publishable key plus the user's session. The service role key exists only in Edge Functions and server-side Next.js code.

## Repository layout

| Path                                        | What it holds                                                                                                  |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `apps/web`                                  | The Next.js app: diner QR flow, owner dashboard, Orders screen and staff redeem page                           |
| `apps/web/proxy.ts`, `apps/web/lib/routing` | Host routing between the three areas                                                                           |
| `apps/web/components/ui`                    | The base UI kit; every state is in the gallery at `/dev/components`                                            |
| `apps/web/e2e`                              | Playwright and axe tests                                                                                       |
| `packages/shared`                           | `@tekmadev/abar-shared`: tokens, theme engine, copy, feature flags; later schemas, DB types and business rules |
| `packages/config`                           | Shared ESLint, TypeScript and Prettier configuration                                                           |
| `supabase/migrations`                       | SQL migrations, append-only once merged                                                                        |
| `supabase/tests`                            | pgTAP tests                                                                                                    |
| `supabase/functions`                        | Edge Functions (Deno 2)                                                                                        |
| `scripts`                                   | Repo checks, such as the token-only style guard                                                                |

## Host routing

One Next.js app serves three areas. `proxy.ts` maps the host to an area and rewrites to its route group:

| Host                                | Area      | Route                       |
| ----------------------------------- | --------- | --------------------------- |
| `abar.food` (`www.` redirects here) | diner     | `app/(diner)` (`/r/<slug>`) |
| `dashboard.abar.food`               | dashboard | `app/(dashboard)/dashboard` |
| `orders.abar.food`                  | orders    | `app/(orders)/orders`       |

In development and on Vercel previews there is only one host, so the areas are reached by path (`/dashboard`, `/orders`). In production, a path that belongs to another area is redirected to that area's host in one 308 hop (never a chain), keeping the query string.

**Before launch** (`lib/routing/prelaunch.ts`), production shows only the opening-soon page: `abar.food/` renders `app/opening-soon`, its icons load as usual, and every other address on any host goes to `abar.food/` with a temporary 307 redirect, so browsers cache nothing that would outlive the launch. Previews and development keep the full app. `ABAR_PRELAUNCH` overrides the default (see `.env.example`). The gate leaves `/access` open: there the Abar team enters a code from the Vercel production settings and gets a signed, httpOnly cookie (`lib/access`) that `proxy.ts` checks before the gate, so that browser sees the full app on every host for 30 days (RUNBOOK, Team access before launch; Q52).

## Rendering

Next.js 16 with Cache Components. Pages are static by default; anything that reads the request (`params`, `cookies`, `headers`) sits inside `<Suspense>` so the static shell streams first. `/r/<slug>` is a partial prerender: the shell is static and the restaurant part streams.

## Themes

Each restaurant has a theme: five color roles (`primary`, `onPrimary`, `primarySoft`, `headerBg`, `onHeader`) from `@tekmadev/abar-shared/theme`, checked for contrast. `ThemeScope` sets the theme's CSS variables on a wrapper element, and every component reads roles through Tailwind classes, never raw colors. Ink, surfaces and status colors are shared by every theme so text contrast never depends on the brand color.

## Performance budget

Diner pages must stay under 170 KB of gzipped JavaScript, a restaurant's pages (`/r/<slug>`: menu, ordering and the welcome gift's sign-up) under 200 KB (Q57, Q58), and every page needs an LCP under 2.5 s on a mid-range phone. Lighthouse CI enforces both on every pull request. Heavy or rarely used client code (the toast viewport, error views, Sentry, PostHog) loads on demand.

## Observability

- **Sentry:** server and edge errors through `instrumentation.ts`, client errors through `instrumentation-client.ts`. The client SDK is imported only when `NEXT_PUBLIC_SENTRY_DSN` is set. No personal data is sent (`sendDefaultPii: false`).
- **PostHog:** loaded after the page is idle. See `docs/ANALYTICS.md`.

## CI and deploys

GitHub Actions runs every check on each pull request (`.github/workflows/ci.yml`). Vercel builds a preview for every pull request and production from `main`. The shared package is published by `.github/workflows/publish-shared.yml` when a `shared-v<version>` tag is pushed.

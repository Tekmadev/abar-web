# Abar web

Abar ("আবার", "again" in Bengali) turns a restaurant's one-time diners into regulars.

This repository holds everything that is not the native app:

- `apps/web`: the Next.js app that serves the diner QR flow (`abar.food`), the owner dashboard (`dashboard.abar.food`) and the Orders screen and staff redeem page (`orders.abar.food`).
- `packages/shared`: `@tekmadev/abar-shared`, the design tokens, copy, schemas and business rules shared with the React Native app.
- `packages/config`: shared ESLint, TypeScript and Prettier configuration.
- `supabase`: database migrations, security rules, Edge Functions and database tests.
- `docs`: the design brief, build plan index, progress log, open questions, architecture and runbook.

Start with [`CLAUDE.md`](CLAUDE.md), [`docs/PROGRESS.md`](docs/PROGRESS.md) and [`docs/RUNBOOK.md`](docs/RUNBOOK.md).

## Requirements

- Node.js 26 LTS (see `.nvmrc`; run `nvm use`)
- pnpm 12 (`npm i -g pnpm@12`)

## Commands

| Command          | What it does                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| `pnpm i`         | Install dependencies                                                                              |
| `pnpm dev`       | Run the web app (http://localhost:3000) and rebuild the shared package on change                  |
| `pnpm build`     | Build everything                                                                                  |
| `pnpm typecheck` | Type-check every package                                                                          |
| `pnpm lint`      | ESLint, Prettier check and the design-token guard                                                 |
| `pnpm test`      | Unit tests (Vitest)                                                                               |
| `pnpm test:db`   | Database tests (pgTAP, needs Docker for the local Supabase stack)                                 |
| `pnpm test:load` | A busy evening on the local Supabase stack (docs/LOAD_TEST.md)                                    |
| `pnpm test:edge` | Edge Function format, lint, typecheck and tests (needs Deno 2)                                    |
| `pnpm lhci`      | Lighthouse CI on diner pages (after a production build)                                           |
| `pnpm e2e`       | End-to-end and accessibility tests (Playwright + axe; build with `ABAR_ENABLE_DEV_PAGES=1` first) |

Local URLs in development (path-prefix mode):

- Diner: http://localhost:3000/r/bella-casa
- Dashboard: http://localhost:3000/dashboard
- Orders screen: http://localhost:3000/orders
- Component gallery (dev and preview only): http://localhost:3000/dev/components

## This repository is public

Never commit secrets, real phone numbers or real customer data. CI runs gitleaks on every pull request. Environment variables are listed in [`.env.example`](.env.example).

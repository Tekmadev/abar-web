# Build plan

The full build plan (version 1.0, 2026-12-10) lives in the Abar project files, under `build-plans/`. It is not copied into this public repository; see `docs/OPEN_QUESTIONS.md` (Q9) for why and how to change that. Change it through the process in its section 17.

Every session reads the full plan before working. This page is only an index.

## Phases

The web app uses version `0.<phase>.x` until launch; the MVP launch is `1.0.0`. One branch and one pull request per phase, and a phase starts only after the previous phase's pull request is merged.

| Phase | Goal |
|---|---|
| W0 | Foundations: monorepo, tokens and theme, base UI kit and gallery, host routing, Supabase, Sentry, PostHog, CI, docs |
| W1 | Database, security rules (RLS with pgTAP tests) and the first full shared package |
| W2 | Owner sign-up and AI brand setup |
| W3 | Menu import and menu editor |
| W4 | Diner QR flow: offer, claim, reward |
| W5 | Diner menu and AI assistant |
| W6 | Ordering and the Orders screen, then printers (W6b) |
| W7 | Staff redeem and staff management |
| W8 | Offers, automations and messaging |
| W9 | Dashboard home, QR codes, settings and "You're live" |
| W10 | Hardening and MVP launch (web 1.0.0) |

Between W1 and W2, outside the plan's phases: the restaurant pre-sign-up form on the opening-soon page, switched off until launch steps are done (`docs/PROGRESS.md`; `docs/RUNBOOK.md`, "Restaurant lead form").

Until launch there is one hosted Supabase project, used for development and for the real restaurant leads, instead of separate development and production projects: see `docs/OPEN_QUESTIONS.md`, Q45, which is revisited at launch.

## Definition of Done (every phase)

1. Every screen matches the canvas design at the target widths, using tokens only.
2. Every screen has its default, loading, empty, error and offline states where relevant.
3. All copy comes from the copy module and follows the brief's voice.
4. Accessibility: 48 px targets, labels on every control, focus states, status shown with icon plus label, axe clean.
5. New logic has tests; new RLS has pgTAP allowed and denied tests; flows have Playwright coverage.
6. CI is fully green. No skipped or `.only` tests.
7. Errors reach Sentry with useful context; key events reach PostHog (listed in `docs/ANALYTICS.md`).
8. `docs/PROGRESS.md` updated; the pull request lists what changed, screenshots at the target widths, and a manual test checklist.
9. If `packages/shared` changed, a new version of `@tekmadev/abar-shared` is published and the change is noted for the app.

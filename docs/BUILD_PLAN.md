# Build plan

The full build plan (version 1.3, 2026-12-22) lives in the Abar project files, under `build-plans/`. It is not copied into this public repository; see `docs/OPEN_QUESTIONS.md` (Q9) for why and how to change that. Change it through the process in its section 17.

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
| W6c | Group ordering at the table, in the app (`docs/GROUP_ORDERING.md`); built after W7 |
| W7 | Staff redeem and staff management |
| W8 | Offers, automations and messaging |
| W9 | Dashboard home, QR codes, settings and "You're live" |
| W10 | Hardening and MVP launch (web 1.0.0) |

Between W4 and W6: a design pass on the screens built so far (below, "Design language").

Between W1 and W2, outside the plan's phases: the restaurant pre-sign-up form on the opening-soon page, switched off until launch steps are done (`docs/PROGRESS.md`; `docs/RUNBOOK.md`, "Restaurant lead form").

## Before the first pilot

Decided by Shajeed on 2026-12-22, after an outside review of the product. These come before any other new feature:

1. **The welcome gift comes with the first order,** on the website or in the app, and is for the next visit. A first bill staff type for a guest counts as one too. Getting it takes a sign-up with a first name, a phone (checked with a texted code) and an email; after Google, only the phone is asked (`docs/OPEN_QUESTIONS.md`, Q131).
2. **An account from the order page.** Someone who ordered on the web without one is offered the gift and the points of that order while they wait, and gets each once (Q82).
3. **A check against robots** before a code is texted, on the website, in the app and at Supabase itself (Q61; RUNBOOK, "Check against robots").
4. **Reminders** (W8), ahead of other new features.
5. **A first reward that fits the place:** setup suggests 500 points for a café and 1,000 for a sit-down restaurant (Q5).

During the pilot: friends can join a group from the browser, once the app's group ordering is done. Starting a group, and being its host, stay in the app (Q132).

After the MVP, in this order: Clover, passes for Apple and Google Wallet, paying at the table (Q133).

Until launch there is one hosted Supabase project, used for development and for the real restaurant leads, instead of separate development and production projects: see `docs/OPEN_QUESTIONS.md`, Q45, which is revisited at launch.

## Design language

Plan version 1.1 (2026-12-16, Shajeed): the Impeccable design skill is Abar's design language, so the product never looks like another AI-generated app. It works **inside** the pinned brand: the Abar brand kit (the Table sun), `docs/DESIGN_BRIEF.md`, the design tokens and the restaurant theme engine, which it never overrides.

- **Mode per surface:** opening-soon and marketing pages are Persuade; the diner menu, claim, reward, ordering, dashboard, Orders and staff pages are Operate (standard kit layout, navigation and controls; the brand shows through type, color, density and one signature move); privacy, terms and help are Read.
- **New screen:** `shape` first. A new surface or a new look waits for Shajeed's pick; a screen inside an existing surface inherits its look.
- **While building:** the Craft floor and the Anti-pattern checklist on every change. Fix at the narrowest level, a token or a kit component (`extract`), never one-off markup.
- **Before a pull request is ready:** `critique` and `audit` on the rendered screens at 360, 390 and 1280 px, every P0 and P1 fixed, scores and open P2 and P3 findings in the PR, then `polish`.
- **Big visual changes** (a redesign, new colors or fonts, `bolder`, `overdrive`) go to Shajeed with before and after screenshots and wait for his yes.
- **`docs/DESIGN.md`** will describe the real system once the first design pass writes it (`document`); sessions keep it current.

The first design pass, before W6, reviews the opening-soon, menu, welcome gift claim, reward, privacy and terms pages, writes `docs/DESIGN.md`, and moves the hand-made buttons and links into the kit. Shajeed picks the bigger changes from its report.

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
10. Impeccable: `critique` and `audit` run on the phase's screens at the target widths, no P0 or P1 left, scores and remaining findings in the pull request.

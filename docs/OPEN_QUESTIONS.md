# Open questions

When something in the plan is wrong, unclear or blocked: add it here, choose the safest reversible option, note it in the pull request, and continue. Close an entry by writing the answer and who decided.

## Open

### From the build plan (section 19)

1. **Product name.** An app called "Abar | ابار" exists in the Food & Drink category on the US and Canadian App Store. Trademark search (CIPO, USPTO) before launch. The name lives only in `packages/shared/src/copy` and config.
2. **Domain.** Is `abar.food` registered? Is a short deep-link domain needed?
3. **Legal wording** for SMS and push consent, the privacy policy and terms needs a lawyer's review. Blocker for W10.
4. **Twilio Canadian sender:** long code or toll-free; expected monthly volume.
5. **Points rule default** (per visit or per dollar) and the first reward threshold.
6. **Setup fee and hardware** (tablet, printer) bundle: not in the MVP. Confirm before W10 whether a manual invoice is enough.
7. **Printer to recommend:** Star mC-Print3 or TSP143IV with CloudPRNT.
8. **Repo visibility:** `abar-web` stays public for now (Vercel free plan). Before real restaurants go live, check Vercel's Hobby plan terms (meant for non-commercial use) and move to Pro if needed.

### Raised in W0

9. **Build plan copy.** The plan asks for the full plan in `docs/BUILD_PLAN.md`. It names specific AI models, vendors and commercial plans, and this repo is public, so W0 keeps the full text in the project files and puts an index in `docs/`. Safe option: index only. Shajeed can ask for the full copy.
10. **Supabase `abar-dev`.** A project named "Abar" (ca-central-1, Postgres 17) already exists; W0 uses it as `abar-dev` rather than creating another. The build machine has no Docker, so pgTAP runs only in CI against a local stack. The CLI on the build machine is signed in (2026-12-12). Migrations reach `abar-dev` only through `.github/workflows/db-deploy-dev.yml`, which runs when they merge into `main`. It needs the `abar-dev` GitHub environment (main only, Shajeed approves each run) with a `SUPABASE_ACCESS_TOKEN` secret; neither exists yet (RUNBOOK, Supabase).
11. **Where browser tests run.** The plan says Playwright runs against a preview. W0 runs Playwright, axe and Lighthouse against a production build inside CI, so results do not depend on a Vercel deploy finishing or on preview protection. A smoke test against the preview URL can be added once the Vercel project exists.
12. **Shared package registry.** Published to GitHub Packages as planned. Installing it needs a token with `read:packages`, also for public packages, and the app repo's workflows need read access granted in the package settings ("Manage Actions access"). If that becomes a burden, npmjs.com with a public package is the alternative.
13. **Consent for analytics.** PostHog keeps its anonymous ID in local storage (no cookies) and runs without a consent banner, with no autocapture or session replay, Do Not Track respected, and person profiles only after sign-in. Whether Canadian law (PIPEDA, Quebec Law 25) needs an opt-in banner for this is part of Q3.
14. **Content Security Policy** is deferred to W10 hardening, when the third-party hosts (Supabase, PostHog, Sentry, Twilio) are final. The other security headers ship in W0.
15. **Soft 404 for streamed pages.** `/r/<slug>` streams, so an impossible slug shows the not-found page with `noindex` but HTTP 200. Real slugs are looked up in W4; revisit then (for example, validate the slug in `proxy.ts` and answer 404 before streaming).
16. **Camera.** `Permissions-Policy` currently denies the camera. The diner web flow does not scan QR codes in the browser; if a web feature ever needs the camera, allow it for that path only.
17. **Shared package versions for the app.** The app pins exact versions. Copy keys the app asked for (`app.tabs.*`, `app.placeholder.body`, `app.permissions.camera`) ship in 0.0.1.

### Raised in W1

22. **Opening hours column.** The plan's `restaurants` table has no opening hours, but the public profile shows hours and ordering checks "restaurant open". W1 adds `restaurants.hours` (JSON, validated by `OpeningHours`). Safe to drop or reshape before launch.
23. **Paused restaurants are public.** Plan 7.7 says the public profile covers `live` restaurants. W1 also shows `paused` ones (profile and menu), so a guest who scans a QR code sees "not taking orders right now" instead of a not-found page. Change `private.is_visible_restaurant` if paused should hide everything.
24. **Daily order numbers start at 1.** The canvas shows "#2041". W1 restarts the number at 1 each local day per restaurant (a short number to call out). If a running number is wanted, only the `assign_daily_number` trigger changes.
25. **Deleting accounts and restaurants.** Append-only tables (consents, points, redemption attempts, order events, audit log) refuse deletes, so deleting a guest or restaurant fails until the admin functions that anonymize and delete exist (privacy flows, W8 and W9). Nothing in W1 deletes either.
26. **Reward item points at a menu version.** `offers.reward_item_id` references a menu item, and items belong to a menu version. When a menu is published again, the offer must be pointed at the new item (W3 publish function), or it falls back to the reward description.
27. **Free modifier picks.** `free_quantity` makes the first N paid picks in a group free, in the order the guest picked them (Toast works the same way). Options that cost nothing or lower the price do not use a free pick.
28. **Type generation and pgTAP locally.** The build machine has no Docker. W1 checked migrations, the seed and every pgTAP file on a local Postgres 17 with a stand-in for the Supabase roles and a minimal pgTAP shim (pgTAP itself is not installed there). CI is the authority: it runs the real Supabase stack and real pgTAP, and regenerates the types.
29. **Demo data on `abar-dev`.** `seed.sql` (five fictional restaurants, a demo owner and staff) is loaded locally and in CI, but the deploy job applies migrations only. `abar-dev` is reachable from the internet, so once staff sign-in exists the well-known demo PIN (1234) would let anyone with a preview link act as demo staff. Safe option: no seed on `abar-dev` until previews or the app need demo data; then load a seed without the staff PIN, once, through the same job.

### Raised in app sign-in support (pulled forward for the app's M2)

39. **Anonymous sign-in limit in production.** Supabase allows 30 anonymous sign-ins per hour per IP address by default. Diners in one restaurant share its Wi-Fi and so one IP address, and a busy evening could reach that limit and stop new diners from browsing. Safe option chosen: 150 per hour per IP address locally, in CI and on `abar-dev` (RUNBOOK, Diner sign-in on abar-dev), and the same for production until real traffic shows otherwise. If abuse shows up, lower it or add a captcha. Decide before `abar-prod` exists.
40. **Anonymous users left after a merge.** When a diner who browsed anonymously signs in with a phone number that already belongs to another account, `redeem_merge_ticket` moves their orders, push tokens and chat sessions to that account but leaves the anonymous auth user in place, with nothing attached to it. Nothing deletes those users, or old merge tickets, yet. Safe option chosen: keep them for now (they have no phone number or name); a later scheduled job deletes anonymous users with nothing attached, and expired or redeemed tickets, after a set number of days.
41. **Legal review of the push consent wording.** Version `push-2026-12` (`consent.push` in the shared copy) names "Abar" as the sender. A lawyer should review it with the rest of Q3, including whether it should name the legal entity that sends the notifications instead of "Abar". The French version planned for Quebec needs the same review. Safe option chosen: use it for development and testing as it is; a reviewed text becomes a new version (new copy key, new version string, new row in `consent_wordings`), and consents already given keep pointing at `push-2026-12`.
42. **Country picker.** Phone sign-in takes +1 numbers only (Canada and the US), through the shared phone helpers. Safe option chosen: +1 only for the app's M2 and the web's W4. A country picker, with validation for other countries and matching allowed countries in Twilio Verify, comes when Abar serves restaurants elsewhere or visitors from abroad need it.
43. **Deleting an account in the app.** App Store review requires an app that creates accounts to let people delete them in the app, and the app plans this for its M6. Deleting a guest is blocked by the append-only tables until the admin functions that anonymize and delete exist (Q25, W8 and W9). Safe option chosen: no delete in the app until that function exists; if M6 comes first, pull the guest delete function forward so the app does not ship without it.
44. **Hosted SMS resend wait.** `abar-dev` lets a number ask for a new code every 5 seconds today. The app and the shared package assume 60 seconds (`SMS_RESEND_WAIT_SECONDS`, and `auth.sms.max_frequency` in `supabase/config.jsonc`). The app's countdown keeps normal use at 60 seconds, but someone calling the API directly could ask for codes more often, and each code costs a Twilio Verify send. Safe option chosen: Shajeed raises it to 60 seconds in the dashboard (RUNBOOK, Diner sign-in on abar-dev), never with `supabase config push`.

### Accounts and settings

18. **Xcode license.** The Xcode license on the build machine is not accepted, so `/usr/bin/git` and `python3` fail unless `DEVELOPER_DIR=/Library/Developer/CommandLineTools` is set. Fix: Shajeed runs `sudo xcodebuild -license accept` once.
19. **GitHub settings.** Turn on secret scanning and push protection for `Tekmadev/abar-web` (repo Settings, then Code security). Plan section 12 assigns this to Shajeed in W0.
20. **Vercel project.** Resolved 2026-12-11: Shajeed created the `abar-web` project in the Tekmadev team and connected `abar.food`. `apps/web/vercel.json` holds the install and build settings.
21. **Canonical diner domain.** Resolved 2026-12-11: `abar.food` is the primary domain in Vercel and `www.abar.food` redirects to it, matching `proxy.ts`. Still to do before those areas go live: add `dashboard.abar.food` and `orders.abar.food` to the Vercel project.

## Decided

- **Database security shape (W1):** default deny with explicit column grants; helpers in a `private` schema; staff, devices and every write that touches money, points, rewards, consent or orders go through server code with the service role. Composite foreign keys keep every row inside its restaurant. See `docs/DATA_MODEL.md`.
- **Shared package entry points (W1):** zod lives only behind `@tekmadev/abar-shared/schemas`, so diner pages that import tokens, copy or rules from the root do not load it (JS budget).

- **Opening-soon page on abar.food** (Shajeed's request, 2026-12-11): production shows a single on-brand page until launch; previews and development keep the full app. The gate is in `proxy.ts` and keyed on `VERCEL_ENV=production`, with `ABAR_PRELAUNCH` to override it. Other addresses get a temporary 307 to `/` (never 308), so nothing outlives the launch in browser caches. Launch: set `ABAR_PRELAUNCH=0` in Vercel production and redeploy (RUNBOOK, Deploys). At Shajeed's request the page shows no Bengali text (no আবার, no name meaning) for now.
- **Shared phone helpers:** `nanpDigits`, `formatNanp`, `isCompleteNanp` and `toE164` moved from the web app to `@tekmadev/abar-shared/phone` so the app formats and builds E.164 the same way (app thread's request).
- **Counted phrases:** copy keys with a count are `{ one, other }` objects read with `tPlural()`. The plural rule is written out per locale instead of using `Intl.PluralRules`, which older React Native engines lack.

- **TypeScript 6.0** (not 7): typescript-eslint supports TypeScript below 6.1 only, so the repo stays on 6.0 until it supports 7.
- **gitleaks** runs as the official binary with a pinned checksum, not the GitHub Action, because the Action needs a paid license for organization repositories.
- **ESLint 10:** some plugins still declare ESLint 9 as a peer dependency. They work; the warnings are expected until they publish updates.
- **Abar logo, the Table sun** (Shajeed approved it on 2026-12-12): the web uses the brand kit's files as they are (`apps/web/public/brand`, and `favicon.ico`, `icon.svg` and `apple-icon.png` in `app/`), and pages show them only through `AbarLogo`, `BrandLoader` and `TableSunArt` in `components/brand`. The kit's SVGs keep their content-credential metadata. Browsers do not pass Reduce Motion into an SVG shown as an image, so the web swaps in the kit's still symbol itself when Reduce Motion is on. On the opening-soon page the loader plays twice and then settles on the still symbol, so the motion stops within five seconds (WCAG 2.2.2). The kit asks for a tomato `theme-color`; the pages keep cream so the browser bar matches the page, and the installed-app manifest uses tomato as the kit asks.

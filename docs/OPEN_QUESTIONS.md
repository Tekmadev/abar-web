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
10. **Supabase `abar-dev`.** A project named "Abar" (ca-central-1, Postgres 17) already exists; W0 uses it as `abar-dev` rather than creating another. The build machine has no Docker, so pgTAP runs only in CI against a local stack. The CLI is not linked yet: someone signed in must run `pnpm exec supabase login` on the build machine, then `pnpm exec supabase link --project-ref iycyawpuhjfhrjacftup`. Nothing has been pushed to the remote project. A workflow that applies migrations to `abar-dev` when a PR merges comes in W1, once its secrets exist.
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

### Raised for the restaurant pre-sign-up form

29. **Where leads are stored.** Leads are real personal data, so they go only to the production Supabase project (`abar-prod`, not created yet), never to `abar-dev`. The migration lands in every project so the schema stays the same, but the form runs only where `ABAR_LEAD_FORM=1`, and the build refuses that switch with the `abar-dev` URL. Waiting on Shajeed: is `abar-prod` on Pro or the free plan? A free project pauses after a week without traffic and has no daily backups. Safe option: the form stays off until the project exists.
30. **Business details and lawyer review.** The consent statements and the privacy notice need the business's legal name, a mailing address, a contact email and the privacy contact (CASL and PIPEDA). They are `null` in `packages/shared/src/business.ts`, so the form cannot be switched on (the build fails) and `/privacy` says the notice is being prepared. A lawyer reviews the wording (Q3) before go-live, including what the notice says about IP addresses: that the form uses them to limit how often it can be sent and keeps only a scrambled code made from them (an HMAC, IPv6 by /64), "usually" deleted after two days and "always within a month" (`privacy.collectBody`, `privacy.keepBody`). Safe option: nothing is shown or collected until both are done.
31. **How long leads are kept.** The privacy notice says a lead is deleted 24 months after the form was sent if the restaurant does not join, or sooner on request. There is no automatic deletion yet: an admin deletes old leads by hand (RUNBOOK, Restaurant lead form) until a scheduled job exists. Confirm 24 months with the lawyer. The IP codes in `lead_submission_attempts` go after two days, but only when someone sends the form; the notice therefore promises "usually after two days, and always within a month", and the same monthly admin pass deletes the older ones. A scheduled job (for example `pg_cron`) would let the notice say two days flat.
32. **Confirmation email and unsubscribe.** The form sends no email to the person who filled it in. The confirmation email, and an unsubscribe link in every later message, come with the email step. Until then people withdraw consent by writing to the privacy contact, and an admin sets `withdrawn_at` on their lead (RUNBOOK).
33. **Vercel Hobby terms.** The Hobby plan is for non-commercial use (Q8), and a form that collects business leads is commercial. Move the project to Pro before the form goes live, and check that the plan includes the WAF rate-limit rule the RUNBOOK asks for. Safe option: the form stays off.
34. **Production migration workflow.** Nothing applies migrations to a production project yet (Q10 covers `abar-dev` only). One is needed before the form goes live, so the lead tables and functions exist in `abar-prod`. Applying the migration by hand from a signed-in machine is the fallback.
35. **Quebec and French.** The form and the notice are English only. A business in Quebec has to offer French (Charter of the French Language), and Law 25 adds duties for Quebec residents. The table already accepts `fr` as a locale; the French copy and a French notice come before the form is promoted in Quebec.
36. **Bot protection.** No CAPTCHA, Turnstile or BotID for now. The form relies on a hidden field, a minimum fill time (only when JavaScript runs), server validation, a per-IP limit keyed on an HMAC of the IP (IPv6 by /64), a global daily cap, and the Vercel WAF rule (30 POSTs per IP in 10 minutes, kept well above the database's 5 so people see the database's message, not the WAF's). Suspected bots get the normal thank-you with nothing stored. If spam gets through, add Turnstile or BotID.
37. **The global daily cap can be used up.** The database refuses new leads after 500 attempts or 200 leads in 24 hours, whoever sends them, so someone rotating IP addresses could fill the cap and block real restaurants for a day. People then see "We can't take your details right now", asking them to try again later today or to email the business, and nothing is stored. The same message serves every limit, so it never blames the person. Safe option: keep the cap (it limits the damage to a day) and rely on the WAF rule; raise it or add Turnstile if it ever triggers.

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

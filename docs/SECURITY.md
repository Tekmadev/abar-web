# Security review

What protects Abar, risk by risk, and the test that fails when it stops doing so. First done in W10 (December 2026). Go through it again before launch and after a change to sign-in, money, points or who may read what.

How the database decides who may read and write is in `docs/DATA_MODEL.md`, "Security model". What to do when a secret or personal data leaks is in `docs/RUNBOOK.md`.

## The OWASP top ten (2021)

| Risk                            | What holds it                                                                                                                                                                                                                         | Checked by                                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Broken access control**       | Row level security on every table, default deny. People signed in write directly to a short list of columns only; everything else goes through functions that check who asks. Every row stays inside its restaurant.                  | pgTAP `010_privileges` (the exact list of direct writes), `020_rls_visibility` (what each person can read in every table), `030` to `320` per area |
| **Cryptographic failures**      | HTTPS only (HSTS). Staff PINs and pairing codes are stored as hashes. Sessions are in httpOnly cookies; only the Orders screen's own token reaches a page's scripts (Q70).                                                            | `010_privileges` (hashes are never readable), unit tests of the cookies                                                                            |
| **Injection**                   | Functions take typed parameters, pin their `search_path` and never build SQL from text. React escapes what people type, and no page inserts raw HTML. Server actions check their input first.                                         | pgTAP, unit tests of the actions                                                                                                                   |
| **Insecure design**             | The server works out prices, rewards and points. A request that is sent twice counts once. Codes cannot be guessed (below).                                                                                                           | `150_place_order`, `190_staff_redeem`, `200_account_code`, `210_points_rewards`, `pnpm test:race`                                                  |
| **Security misconfiguration**   | Security headers on every answer, and the content security policy on every page (below). Component pages and test tools are not in a production build.                                                                                | `apps/web/e2e/security.spec.ts`; every browser test fails when a page breaks the policy                                                            |
| **Vulnerable components**       | `pnpm audit` found nothing known on 2026-12-20. Packages less than a day old are refused, and install scripts are blocked except for the listed ones.                                                                                 | Run `pnpm audit` before each release                                                                                                               |
| **Sign-in failures**            | Codes by text message through Supabase Auth, which limits them, behind a check against robots (off until its keys are set). An account's phone or Google link changes only after a code. Wrong staff PINs close a screen for a while. | `090_app_sign_in_support`, `140_link_google_on_merge`, `190_staff_redeem`                                                                          |
| **Data integrity failures**     | CI must pass before a merge, migrations only go forward, and Shajeed approves each one that reaches the hosted database. Consent, points and the history of orders can only be added to.                                              | `scripts/check-migrations.mjs`, `scripts/check-versioned-text.mjs`, pgTAP `050`, `060`                                                             |
| **Logging failures**            | `audit_log`, `order_events` and `redemption_attempts` keep who did what. Errors go to Sentry without names, numbers or typed text, where Sentry is set up.                                                                            | pgTAP, unit tests of the reports                                                                                                                   |
| **Server-side request forgery** | The server calls only Supabase, Anthropic, Expo, Cloudflare's check against robots and the email service, at addresses from its settings. It never opens an address a person typed.                                                   | Read in the review                                                                                                                                 |

## Content security policy

`apps/web/lib/security/content-security-policy.ts` builds it and `next.config.ts` sends it with every answer except the build's own files (`/_next/static`), where a browser would not read it and it would count against the pages' script budget.

- Scripts, styles and fonts come from the site itself, pictures also from its Supabase project. Data goes to the site, Supabase, and to PostHog and Sentry only where their keys are set. No frames, in either direction, and forms go only to the site. Where the check against robots is on, Cloudflare's script and frame (`challenges.cloudflare.com`) are allowed too.
- **Inline scripts stay allowed.** Next.js writes some into each page, and a page that is prepared ahead cannot carry a fresh nonce per visit. Giving that up would make the menu slower for every guest. Sources elsewhere stay blocked, so a script that got in could not load more or send data to an address of its own.
- `object-src` is the site itself, because Safari shows our PDF of table cards that way.
- Previews also allow Vercel's comment toolbar.
- PostHog loads no scripts of its own (`disable_external_dependency_loading`).

A new outside service needs its address added there. The browser tests fail until it is.

## Codes and how often they can be tried

| Code                  | Possibilities                        | Limit                                                                                   |
| --------------------- | ------------------------------------ | --------------------------------------------------------------------------------------- |
| Group order           | 30^16                                | None needed                                                                             |
| Orders screen pairing | 2^256                                | Ten minutes, once                                                                       |
| Guest's account       | 30^8                                 | 10 unknown codes in 10 minutes close the screen; only a paired, unlocked screen can ask |
| Reward                | 30^6, and only at its own restaurant | The same limit                                                                          |
| Staff PIN             | 10^4 to 10^6, easy ones refused      | 5 wrong ones in 15 minutes close the screen                                             |
| Table or counter (QR) | 30^8, public anyway                  | None (OPEN_QUESTIONS 126)                                                               |

Texted sign-in codes: a check against robots comes before each one (`docs/RUNBOOK.md`, "Check against robots"), then the site's limits per number and per address (OPEN_QUESTIONS 61). When Cloudflare cannot say whether a person is asking, no code is texted.

Other limits: 5 orders per account in 10 minutes, 10 group orders started per guest in an hour, 10 phones per account for notifications, the menu chat's and the menu import's limits (`docs/AI.md`), the lead form's (`docs/DATA_MODEL.md`), and Supabase Auth's on codes and anonymous sign-ins (`docs/RUNBOOK.md`).

## Supabase's security advisor

Run on the hosted project on 2026-12-20: no errors. Its warnings are expected:

- **Functions that visitors or signed-in people may call as definer.** That is how Abar works: the function checks who asks. Five are open to visitors, and `010_privileges` lists them.
- **Policies that let anonymous sign-ins in.** An anonymous session is an account that sees only its own orders and phones.
- **Tables with row security and no policy** are in the `private` schema: nobody reads them directly.
- **Leaked password protection** is off. Nobody has a password yet; it goes on with email accounts for owners (OPEN_QUESTIONS 104).

## Still to do before launch

- `abar-prod` with its backups, and monitoring (W10).
- A firewall rule per address in Vercel for the whole site (OPEN_QUESTIONS 126).
- A look from outside by someone who did not build it (OPEN_QUESTIONS 127).

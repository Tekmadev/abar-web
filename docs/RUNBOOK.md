# Runbook

How to set up, run, release and recover. Keep it short and correct.

## Local setup

1. Node 26 (`nvm use`) and pnpm 12 (`npm i -g pnpm@12`).
2. `pnpm i`
3. Copy `.env.example` to `apps/web/.env.local` and fill in dev values only (never production keys). Everything is optional in development: without a key, that service is simply off.
4. `pnpm dev`, then open http://localhost:3000/dev/components.

### Build machine notes (Mac Mini)

- If `git` or `python3` complain about the Xcode license, either accept it once (`sudo xcodebuild -license accept`) or prefix commands with `DEVELOPER_DIR=/Library/Developer/CommandLineTools`.
- There is no Docker on the build machine, so `pnpm test:db` runs in CI only.

## Checks

| What                                             | Command                                                                                |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Everything CI runs, except database and browsers | `pnpm typecheck && pnpm lint && pnpm test`                                             |
| Database (needs Docker)                          | `pnpm exec supabase db start && pnpm test:db`                                          |
| Edge Functions (needs Deno 2)                    | `pnpm test:edge`                                                                       |
| End-to-end and accessibility                     | `ABAR_ENABLE_DEV_PAGES=1 pnpm --filter @abar/web build && pnpm --filter @abar/web e2e` |
| Lighthouse                                       | `pnpm --filter @abar/web build && pnpm lhci` (reports in `.lighthouseci/reports`)      |

## Supabase

- `abar-dev` is the Supabase project named "Abar" (ref `iycyawpuhjfhrjacftup`, Canada Central). `abar-prod` does not exist yet.
- Link the CLI once (needs a person signed in): `pnpm exec supabase login`, then `pnpm exec supabase link --project-ref iycyawpuhjfhrjacftup`.
- New migration: `pnpm exec supabase migration new <name>`. Migrations are append-only once merged: fix mistakes with a new migration.
- Never push migrations to a remote project by hand during a build session. CI applies them to `abar-dev` (from W1); `abar-prod` only through the manual, approved workflow.

## Releasing the shared package

1. Bump `packages/shared/package.json` and add a `CHANGELOG.md` entry that tells the app what to update.
2. Merge to `main`.
3. Tag the merge commit and push the tag: `git tag shared-v<version> && git push origin shared-v<version>`.
4. `.github/workflows/publish-shared.yml` checks the tag matches the version, builds, tests and publishes to GitHub Packages.
5. Tell the app thread the new version.

Consumers install with an `.npmrc` that maps the scope: `@tekmadev:registry=https://npm.pkg.github.com`, plus a token with `read:packages`. pnpm 12 does not expand `${...}` placeholders in a project `.npmrc`, so pass the token through pnpm's environment config or a user-level `.npmrc` instead (the app repo shows the working setup); the publish workflow here uses the user-level file that `actions/setup-node` writes. In the app repo's GitHub Actions, give that repo read access in the package settings ("Manage Actions access") and use `GITHUB_TOKEN`.

## Deploys

- Vercel builds a preview for every pull request and production from `main`.
- Project setup (once): in Vercel, Add New, Project, import `Tekmadev/abar-web`, set Root Directory to `apps/web`, keep "Include files outside the root directory" on, and deploy. Vercel reads the pnpm version from `packageManager` and Node 26 from `engines` in `package.json`; `apps/web/vercel.json` sets the install command and the build command (the shared package, then the app). Production domain: `abar.food`, with `www.abar.food` redirecting to it (the app also sends `www` to the apex, so the redirect must never point the other way).
- Environment variables go in the Vercel project settings, never in the repo. See `.env.example`.
- Dev pages (`/dev/components`, and `/dev/opening-soon` with the lead form on and fictional business details) are on for previews and off in production.
- **Before launch, abar.food shows only the opening-soon page**; previews show the real app. To preview the page locally: `ABAR_PRELAUNCH=1 pnpm --filter @abar/web exec next start` after a build. To launch: add `ABAR_PRELAUNCH=0` to the Vercel production environment and redeploy production. Then delete `app/opening-soon` and `lib/routing/prelaunch.ts` in a follow-up PR. Move the restaurant lead form (below) to its new home first if it is still on.

## Restaurant lead form

The pre-sign-up form on the opening-soon page, and the notice at `/privacy`. It is off unless `ABAR_LEAD_FORM=1`. With the switch on, the build stops and lists what is missing until everything below is in place.

### Turning it on, in this order

1. **Production project.** Create `abar-prod` in Canada Central (Q29). Never point the form at `abar-dev`: leads are real personal data, and the build refuses the `abar-dev` URL.
2. **Production migration workflow** (Q34). It applies every migration, including `20261212200000_restaurant_leads.sql`, to `abar-prod`. Check in the dashboard (Table Editor) that `restaurant_leads` and `lead_submission_attempts` exist.
3. **Vercel environment variables, Production only** (never Preview or Development; mark the secret ones Sensitive):
   - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` of `abar-prod`.
   - `SUPABASE_SECRET_KEY`: a secret key (`sb_secret_...`) of `abar-prod`, from Project Settings, API Keys. Give it its own name (for example `web-lead-form`) so it can be revoked alone. The app sends it only in the `apikey` header, from server code.
   - `ABAR_LEAD_IP_SECRET`: at least 32 random characters, for example the output of `openssl rand -hex 32`. It keys the HMAC of visitor IP addresses for the rate limit.
   - Optional, all three or none: `RESEND_API_KEY`, `ABAR_LEAD_NOTIFY_EMAIL` (who gets told about each new lead) and `ABAR_EMAIL_FROM` (an address on a domain verified in Resend). The notification holds the restaurant name, contact name and city, never the email address or phone number.
4. **Vercel WAF rate-limit rule** (project Firewall, Configure, New rule): if the request method is POST and the path is `/` or `/opening-soon`, rate limit with a fixed window of 10 minutes and 30 requests per IP address. Start with the action **Log**, watch the firewall log for a week, then change it to **Deny**. The form posts to the page address, and abar.food serves the page at `/`, so both paths are needed. Keep the rule well above the database's own limit of 5 submissions per IP in 10 minutes (Q37): when the database says no, the person sees why and an email address to write to instead, but when the WAF says no they get only the generic "couldn't send" message. The WAF is for floods that should not reach the app at all; people correcting a typo, or sharing one office or mobile network address, must reach the database's limit first. If the log shows real visitors near 30, raise it rather than lower the database's limit.
5. **Business details** in `packages/shared/src/business.ts`: legal name, mailing address, contact email and the privacy contact (Q30). The repo is public, so use only details the business publishes anyway. The consent wording is recorded with a hash of the exact text shown, so changing a detail later is fine: new leads simply carry the new hash.
6. **Lawyer review** of the consent statements (copy keys `leads.consent.invite` and `leads.consent.news`), the notice (`privacy.*`) and the retention period (Q31). A preview deploy shows the notice with the real details at `/privacy`; while a detail is missing, previews and development show `[missing: ...]` in its place.
7. **Script budget with the form on:** build with the form on and run `pnpm lhci`; `/opening-soon` must stay under 170 KB of scripts. With the real business details in place, locally: `ABAR_ENABLE_DEV_PAGES=1 ABAR_LEAD_FORM=1 NEXT_PUBLIC_SUPABASE_URL=https://<abar-prod project ref>.supabase.co SUPABASE_SECRET_KEY=sb_secret_example ABAR_LEAD_IP_SECRET=$(openssl rand -hex 32) pnpm --filter @abar/web build`, then `pnpm lhci`. Placeholders are enough: the build only checks their format, and Lighthouse never sends the form. CI checks the same page with fictional details at `/dev/opening-soon` on every pull request; this step checks the build that will go live. Measured on the branch that added the form: 161.4 KB.
8. **Switch on:** add `ABAR_LEAD_FORM=1` to Production and redeploy production. Then send one lead with your own details, check it in the table (below) and the notification email, and delete it.

### Reading leads

The web app's secret key cannot read leads: the service role may only add a lead, read its id and dates, and set `notified_at`. Read them as an admin in the `abar-prod` dashboard, in the SQL Editor (it runs as `postgres`) or the Table Editor:

```sql
select created_at, restaurant_name, contact_name, email, phone, city, news_opt_in, withdrawn_at
from public.restaurant_leads
order by created_at desc;
```

Leads with `notified_at` still empty after a few minutes are ones whose notification email failed (the error is in Sentry). Never copy leads into issues, pull requests, chats or this repo.

### Withdrawals and deletion

- **Withdrawal** (Q32), until the email step brings an unsubscribe link: `update public.restaurant_leads set withdrawn_at = now() where lower(email) = lower('<their email>');`. Never contact a lead with `withdrawn_at` set.
- **Deletion on request:** `delete from public.restaurant_leads where lower(email) = lower('<their email>');`. It cannot be undone, except from a backup.
- **Retention** (Q31): once a month, until a scheduled job exists, delete leads of restaurants that did not join: `delete from public.restaurant_leads where created_at < now() - interval '24 months';`.
- `lead_submission_attempts` holds only HMACs of IP addresses (IPv6 by /64). Each new submission removes rows older than two days, but nothing does while no one submits, so in the same monthly pass run `delete from public.lead_submission_attempts where created_at < now() - interval '2 days';`. The privacy notice promises they go "usually after two days, and always within a month": skipping the monthly pass breaks that promise.

### Rotating and turning off

- `SUPABASE_SECRET_KEY`: create a new secret key in `abar-prod`, put it in Vercel, redeploy, then delete the old key.
- `ABAR_LEAD_IP_SECRET`: replace it in Vercel and redeploy. Per-IP counts start again because old hashes no longer match; nothing else changes.
- `RESEND_API_KEY`: create a new key in Resend, put it in Vercel, redeploy, then revoke the old one.
- **Off:** set `ABAR_LEAD_FORM=0` (or remove it) in Production and redeploy. The form disappears and stored leads stay. A form still open in a browser gets the "couldn't send" message.

## If a secret is committed

1. **Rotate it first**, at the provider (Supabase, Twilio, Sentry, PostHog, Anthropic, Vercel, GitHub). Removing the commit is not enough: the repo is public and the secret must be treated as known.
2. Update the new value in Vercel, Supabase function secrets or GitHub Actions secrets.
3. Remove the value from the code and from history if practical.
4. Add a line below: date, what leaked, when it was rotated, who did it.

### Secret incidents

None.

## If CI's secret scan fails

Read the finding (`gitleaks` prints the file, line and rule, with the value redacted). If it is a real secret, follow the steps above. If it is a false positive in a generated file, add the path to the allowlist in `.gitleaks.toml` in the same pull request, with a comment.

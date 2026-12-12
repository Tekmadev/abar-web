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
- The CLI on the build machine is signed in (Shajeed ran `pnpm exec supabase login` on 2026-12-12). Remote commands take `--remote=iycyawpuhjfhrjacftup`, so linking is optional. Run it from the repo with Node 26 (`nvm use 26`).
- New migration: `pnpm exec supabase migration new <name>`. Migrations are append-only once merged: fix mistakes with a new migration. The "Migration rules" CI check refuses a pull request that edits, renames or deletes a merged migration, or adds one whose timestamp is not after the newest on `main` (`scripts/check-migrations.mjs`).
- Never push migrations to a remote project by hand during a build session. `.github/workflows/db-deploy-dev.yml` applies them to `abar-dev` when they merge into `main`; `abar-prod` only through the manual, approved workflow. A dry run that only lists what would be applied is fine from the build machine: `pnpm exec supabase db push --dry-run --remote=iycyawpuhjfhrjacftup`.
- `abar-dev` gets migrations only, not `seed.sql` (Q29).
- `abar-dev` has a function `public.rls_auto_enable()` that a dashboard setting created (it turns on RLS for new tables). Anyone, including `anon`, could execute it, and the security advisor flags that. The app sign-in support migration (`supabase/migrations/*_app_sign_in_support.sql`) revokes execute from `public`, `anon` and `authenticated` when the function exists (local and CI do not have it), so the warning clears on the first deploy run after that migration merges.

### Deploy job setup (once, before the job first reaches `main`)

GitHub creates a missing environment with no rules the first time a job names it, so do these in order:

1. GitHub, repo Settings, Environments, New environment, name `abar-dev`.
2. Deployment branches and tags: choose "Selected branches and tags" and add one rule, branch `main`. Not "Protected branches only": `main` has no branch protection, and then every branch could use the secret.
3. Required reviewers: add Shajeed. Each deploy then waits for one approval before the job can read the token. Anyone with write access can push to `main`, so this approval is what keeps the token from a changed workflow. Leave "Prevent self-review" off while Shajeed is the only reviewer.
4. Create the token in Supabase (avatar menu, Account, Access Tokens). If it offers a token scoped to one project, choose `abar-dev` with only these permissions: `database_write`, `database_pooling_config_read`, `projects_read` (the ones `supabase db push --help` lists). Otherwise use a personal access token: it can act on every project in the account, so it must be replaced by a scoped token, or moved off this account, before `abar-prod` exists. Name it `github-actions abar-dev` and give it an expiry date.
5. Add it to the environment (Environment secrets, Add secret): name `SUPABASE_ACCESS_TOKEN`.
6. Check: `gh api repos/Tekmadev/abar-web/environments/abar-dev/deployment-branch-policies --jq '.branch_policies[].name'` prints only `main`.

Run it by hand from the Actions tab (Database deploy, Run workflow) on `main` only; on any other branch the job skips.

### When the deploy job fails

- "SUPABASE_ACCESS_TOKEN is missing" or "cannot read project": the token is missing, expired or revoked. Replace it (below). An "IPv6 is not supported" error from the CLI means the same thing, not a network problem: never put a database URL or password in CI instead.
- "Found local migration files to be inserted before the last migration on remote database": a migration with an older timestamp merged after a newer one was applied (the CI check should have stopped it). Run the workflow by hand on `main` with "include_all" ticked, once.
- Replacing the token: create the new one (step 4), paste it over the environment secret, run the workflow by hand on `main` and wait for it to pass, then delete the old `github-actions abar-dev` token in Supabase. The same page lists the build machine's own CLI sign-in token: leave that one.

### Diner sign-in on abar-dev (hosted)

Diners sign in with their phone number and an SMS code, and can browse and order before that with an anonymous sign-in. These are the intended settings on `abar-dev`. Shajeed sets them in the Supabase dashboard, under Authentication; a build session never changes them. `supabase/config.jsonc` mirrors them for local development and CI, except the phone provider, which stays off there (the comment in that file says why).

- **Phone provider:** on, with Twilio Verify as the SMS provider (Sign In / Providers, Phone). Shajeed enters the Twilio account SID, auth token and Verify service SID himself, in the dashboard only. They never go in the repo, a build session, an issue or a chat.
- **Phone confirmations:** on (same panel).
- **Code lifetime:** Twilio Verify sets it, 10 minutes by default. With Twilio Verify the panel has no SMS OTP expiry field, and only Twilio support can change the lifetime. The local config uses 600 seconds to match.
- **Resend wait:** 60 seconds between codes to the same number, the same as `SMS_RESEND_WAIT_SECONDS` in the shared package and `auth.sms.max_frequency` in `supabase/config.jsonc`. The hosted value is 5 seconds today and should be raised to 60 in the dashboard (Q44). If the dashboard does not show the field, the Management API's auth config update accepts `sms_max_frequency` on its own; change only that field, never the whole config.
- **Anonymous sign-ins:** on (Sign In / Providers, "Allow anonymous sign-ins").
- **Anonymous sign-in limit:** 150 per hour per IP address (Rate Limits). Many diners in one restaurant share its Wi-Fi and so one IP address (Q39).
- **Test phone numbers:** set only in the dashboard (Phone panel, test phone numbers and codes, with an expiry date) and shared privately with the people who test. They never go in the repo, its tests, fixtures, docs or pull requests.

To read the hosted values safely, compare them with a scratch copy of the config, from the repo with Node 26. `config diff` is read-only: it changes nothing on the project or on disk. Use the `abar-dev` ref from the list above.

```sh
dir="$(mktemp -d)" && mkdir "$dir/supabase" && cp supabase/config.jsonc "$dir/supabase/"
pnpm exec supabase config diff --remote=<abar-dev ref> --workdir "$dir"
rm -rf "$dir"
```

The lines it prints are where `abar-dev` differs from the copy. The phone provider always differs, because it is off locally. To check one intended value, edit the copy, not the repo file. The output can show hosted identifiers such as the Verify service SID: read it in the terminal and do not paste it into an issue, a pull request or a chat.

**Never run `supabase config push` with the repo config.** It sends every setting in the file to the hosted project, so it could turn the phone provider off and overwrite the Twilio Verify credentials, along with other hosted auth settings. Change hosted auth settings in the dashboard.

## Releasing the shared package

1. Bump `packages/shared/package.json` and add a `CHANGELOG.md` entry that tells the app what to update.
2. Merge to `main`.
3. Tag the merge commit and push the tag: `git tag shared-v<version> && git push origin shared-v<version>`.
4. `.github/workflows/publish-shared.yml` checks the tag matches the version, builds, tests and publishes to GitHub Packages.
5. Tell the app thread the new version.

A prerelease (for example `shared-v0.2.0-next.0`) may be tagged on a pull request's branch once its CI is green, so the app can start before the merge. It is published under the `next` tag. Set the version back to the final number before the pull request merges.

Consumers install with an `.npmrc` that maps the scope: `@tekmadev:registry=https://npm.pkg.github.com`, plus a token with `read:packages`. pnpm 12 does not expand `${...}` placeholders in a project `.npmrc`, so pass the token through pnpm's environment config or a user-level `.npmrc` instead (the app repo shows the working setup); the publish workflow here uses the user-level file that `actions/setup-node` writes. In the app repo's GitHub Actions, give that repo read access in the package settings ("Manage Actions access") and use `GITHUB_TOKEN`.

## Deploys

- Vercel builds a preview for every pull request and production from `main`.
- Project setup (once): in Vercel, Add New, Project, import `Tekmadev/abar-web`, set Root Directory to `apps/web`, keep "Include files outside the root directory" on, and deploy. Vercel reads the pnpm version from `packageManager` and Node 26 from `engines` in `package.json`; `apps/web/vercel.json` sets the install command and the build command (the shared package, then the app). Production domain: `abar.food`, with `www.abar.food` redirecting to it (the app also sends `www` to the apex, so the redirect must never point the other way).
- Environment variables go in the Vercel project settings, never in the repo. See `.env.example`.
- Dev pages (`/dev/components`) are on for previews and off in production.
- **Before launch, abar.food shows only the opening-soon page**; previews show the real app. To preview the page locally: `ABAR_PRELAUNCH=1 pnpm --filter @abar/web exec next start` after a build. To launch: add `ABAR_PRELAUNCH=0` to the Vercel production environment and redeploy production. Then delete `app/opening-soon` and `lib/routing/prelaunch.ts` in a follow-up PR.

## If a secret is committed

1. **Rotate it first**, at the provider (Supabase, Twilio, Sentry, PostHog, Anthropic, Vercel, GitHub). Removing the commit is not enough: the repo is public and the secret must be treated as known.
2. Update the new value in Vercel, Supabase function secrets or GitHub Actions secrets.
3. Remove the value from the code and from history if practical.
4. Add a line below: date, what leaked, when it was rotated, who did it.

### Secret incidents

None.

## If CI's secret scan fails

Read the finding (`gitleaks` prints the file, line and rule, with the value redacted). If it is a real secret, follow the steps above. If it is a false positive in a generated file, add the path to the allowlist in `.gitleaks.toml` in the same pull request, with a comment.

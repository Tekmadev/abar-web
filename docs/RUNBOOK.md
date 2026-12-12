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

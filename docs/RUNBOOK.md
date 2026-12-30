# Runbook

How to set up, run, release and recover. Keep it short and correct.

## Local setup

1. Node 26 (`nvm use`) and pnpm 12 (`npm i -g pnpm@12`).
2. `pnpm i`
3. Copy `.env.example` to `apps/web/.env.local` and fill in dev values only. Everything is optional in development: without a key, that service is simply off. For Supabase, use the local stack, or the hosted project's URL and publishable key; never its secret keys, database password or connection string, because it holds real leads (Supabase, below).
4. `pnpm dev`, then open http://localhost:3000/dev/components.

### Build machine notes (Mac Mini)

- If `git` or `python3` complain about the Xcode license, either accept it once (`sudo xcodebuild -license accept`) or prefix commands with `DEVELOPER_DIR=/Library/Developer/CommandLineTools`.
- There is no Docker on the build machine, so `pnpm test:db` runs in CI only.

## Checks

| What                                             | Command                                                                                |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Everything CI runs, except database and browsers | `pnpm typecheck && pnpm lint && pnpm test`                                             |
| Database (needs Docker)                          | `pnpm exec supabase db start && pnpm test:db`                                          |
| A busy evening (needs Docker), docs/LOAD_TEST.md | `pnpm exec supabase start && pnpm test:load`                                           |
| Edge Functions (needs Deno 2)                    | `pnpm test:edge`                                                                       |
| End-to-end and accessibility                     | `ABAR_ENABLE_DEV_PAGES=1 pnpm --filter @abar/web build && pnpm --filter @abar/web e2e` |
| Lighthouse                                       | `pnpm --filter @abar/web build && pnpm lhci` (reports in `.lighthouseci/reports`)      |

## Supabase

- There is one hosted project: the one named "Abar" in the dashboard (Canada Central, free plan). These docs, the deploy job and its GitHub environment call it `abar-dev`. Shajeed decided on 2026-12-12 to keep it as the only project until launch (Q45): it is used for development and holds the real restaurant leads once the form is on. Its ref is `SUPABASE_PROJECT_REF` in `.github/workflows/db-deploy-dev.yml`.
- The CLI on the build machine is signed in (Shajeed ran `pnpm exec supabase login` on 2026-12-12). Remote commands take `--remote=<project ref>`, so the project is never linked (rules below). Run it from the repo with Node 26 (`nvm use 26`).
- New migration: `pnpm exec supabase migration new <name>`. Migrations are append-only once merged: fix mistakes with a new migration. The "Migration rules" CI check refuses a pull request that edits, renames or deletes a merged migration, or adds one whose timestamp is not after the newest on `main` (`scripts/check-migrations.mjs`).
- Never push migrations to the hosted project by hand during a build session. `.github/workflows/db-deploy-dev.yml` applies them when they merge into `main`, once Shajeed approves the run. A dry run that only lists what would be applied is fine from the build machine: `pnpm exec supabase db push --dry-run --remote=<project ref>`.
- The hosted project gets migrations only, never `seed.sql` (Q29, Q45).
- The hosted project has a function `public.rls_auto_enable()` that a dashboard setting created (it turns on RLS for new tables). Anyone, including `anon`, could execute it, and the security advisor flags that. The app sign-in support migration (`supabase/migrations/*_app_sign_in_support.sql`) revokes execute from `public`, `anon` and `authenticated` when the function exists (local and CI do not have it), so the warning clears on the first deploy run after that migration merges.

### Rules for the hosted project

Once the form is on, the project holds real personal data, and the free plan has no backups. So:

- Never run `supabase db reset`, `seed.sql`, `pnpm test:db`, pgTAP or any other test against it. pgTAP and the seed run only on a local database and in CI. `pnpm db:types` reads the local stack (or `ABAR_TYPES_DB_URL` pointing at a local database), never the hosted project.
- Never link the CLI to it (`supabase link`): a linked project turns `--linked` commands, such as `supabase db reset --linked`, into commands on real data. Use `--remote=<project ref>` for the dry run above, and nothing else.
- Schema changes go only through migrations and the deploy job. The job runs `supabase db push` and nothing else: no seed, no reset, no tests. `scripts/db-deploy-workflow.test.mjs` fails if that changes, or if the job loses its `main`-only, approved environment.
- Build sessions read only counts from the lead tables, for example `select count(*) from public.restaurant_leads;` or the counts by source in Reading leads, never lead details (names, emails, phone numbers, cities), unless Shajeed asks for them in the conversation. Reading, correcting, withdrawing and deleting leads are Shajeed's tasks in the dashboard (Restaurant lead form, below).
- Leads never go into this repo, tests, fixtures, seeds, screenshots, logs, issues, pull requests or chats.
- The project's secret keys, its database password and its connection string never enter a build session, an issue, a pull request or a chat. Copy them only into Vercel's environment variables (Restaurant lead form, step 3), and keep the database password in your password manager.
- Anything development puts in the project is fictional (example.com addresses) and is removed afterwards.

### Deploy job setup (once, before the job first reaches `main`)

Done on 2026-12-12: the environment, its `main`-only rule, Shajeed as required reviewer and the secret are in place, and the first run applied W1. The token expires after 90 days (about 2027-03-12): replace it before then (below).

GitHub creates a missing environment with no rules the first time a job names it, so do these in order:

1. GitHub, repo Settings, Environments, New environment, name `abar-dev`.
2. Deployment branches and tags: choose "Selected branches and tags" and add one rule, branch `main`. Not "Protected branches only": `main` has no branch protection, and then every branch could use the secret.
3. Required reviewers: add Shajeed. Each deploy then waits for one approval before the job can read the token. Anyone with write access can push to `main`, so this approval is what keeps the token from a changed workflow. Leave "Prevent self-review" off while Shajeed is the only reviewer.
4. Create the token in Supabase (avatar menu, Account, Access Tokens). If it offers a token scoped to one project, choose the hosted project with only these permissions: `database_write`, `database_pooling_config_read`, `projects_read` (the ones `supabase db push --help` lists). Otherwise use a personal access token: it can act on every project in the account, so replace it with a scoped token as soon as Supabase offers one. Name it `github-actions abar-dev` and give it an expiry date.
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

### Check against robots

Every texted code costs money, and a script that asks for thousands can run up a bill. Cloudflare Turnstile checks that a person is asking. Most people never see it; when Cloudflare is not sure, a box shows that they press once. Off until its keys are set.

Three things together stop a script, and each has its own switch:

| What                                             | Stops                                                                           | Where                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------------- | --------------------------------------- |
| Twilio's list of countries, and its fraud guard  | Texts to expensive numbers abroad, whoever asks                                 | Twilio console                          |
| The site's own check (`lib/auth/robot-check.ts`) | A script that plays the sign-in forms on abar.food                              | Two keys in Vercel                      |
| Supabase's check ("CAPTCHA protection")          | A script that asks Supabase itself, with the public key any page or app carries | Supabase dashboard, with the secret key |

Shajeed does all of it; a build session never sees the secret key. In this order:

1. **Twilio, now.** Countries: at https://console.twilio.com/us1/develop/verify/settings/geopermissions allow only Canada and the United States, since the site and the app text only +1 numbers. Fraud Guard: in Verify, Services, open Abar's service and check on its fraud settings (the SMS tab in the older console) that Fraud Guard is enabled; it is set per service.
2. **The widget.** At https://dash.cloudflare.com/?to=/:account/turnstile choose Add widget. Name: Abar. Hostname: `abar.food`, which covers `dashboard.abar.food` and `orders.abar.food`. Mode: Managed. If it asks for a region, keep the worldwide one: it cannot be changed later. Cloudflare then shows a site key and a secret key.
3. **The site.** In Vercel, project abar-web, Settings, Environment Variables, for **Production only**: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (the site key) and `TURNSTILE_SECRET_KEY` (the secret key, marked sensitive). Redeploy. The build stops if one is missing.
4. **Try it at once:** sign in at https://abar.food/dashboard with a real number. The code should come as before. If it does not, delete both variables and redeploy.
5. **The app and the team's panel, both before step 6.** Supabase then refuses every sign-in that brings no token.
   - **Everybody who tests has app 0.8.0 or newer.** It is the first one that can send a token. An older one cannot learn it from an over-the-air update: it takes the new build itself (the APK, or on an iPhone the build from Xcode). With an app 0.7 nobody can get a code, or order without an account, after step 6. An app whose build is older than `min_supported_build` asks for the new one (DATA_MODEL, "App releases"), so record 0.8.0 with its own build number there.
   - **The panel has the site key.** In Vercel, project abar-admin, for Production only: `TURNSTILE_SITE_KEY`, the same site key as in step 3 (never the secret key). Redeploy, and sign in there once. If the panel's address does not end in `abar.food`, add it to the widget's hostnames first. Without the key, nobody can sign in to the panel after step 6.
6. **Supabase:** https://supabase.com/dashboard/project/iycyawpuhjfhrjacftup/auth/protection, Bot and Abuse Protection, "Enable CAPTCHA protection", provider Cloudflare Turnstile, the same secret key, Save.
7. **Try all five at once:** a code on the website, an order on the website without an account, a code in the app, an order in the app without an account, and signing in to the panel. If any fails, switch step 6 off again: it counts right away, without a deploy.

After step 6:

- The site asks Supabase with its secret key, which Supabase lets through without a second check. A token counts once, so it could not be checked twice.
- **Previews can no longer text codes or take orders without an account,** because they have no secret key. Look at those flows on abar.food with team access, or on a local stack.
- One way stays open: a signed-in session, also one without an account, can ask for a code to add or change its number (`PUT /user`), which Supabase does not check. Getting such a session takes a token or the site's own limits, and each session waits 60 seconds between codes.

When Cloudflare is down, the site texts no codes, and the page asks to try again later. People who are signed in notice nothing. If it lasts, delete the two variables, redeploy and switch step 6 off.

### Diner sign-up on the web

The sign-up behind an order's page (`/r/<slug>/order/<id>/claim`) signs diners in on the server: the site calls Supabase Auth itself and keeps the session in an httpOnly cookie (`abar_session`, 30 days, refreshed by `proxy.ts`). It uses the phone settings above; nothing else is needed for texted codes.

- **Diner's address for Supabase's limits (optional).** Supabase counts code requests by the address that calls it, which is Vercel's. To count each diner instead, set `ABAR_AUTH_FORWARD_IP=1` in Vercel; the site then sends the diner's address in `sb-forwarded-for`, which Supabase accepts only with the secret key (`SUPABASE_SECRET_KEY`, server only; the build stops if it is missing). In the Supabase dashboard, check that rate limits use the forwarded address. The site's own limits (Q61) apply either way.
- **Google sign-up (optional, off by default).** Shajeed turns on the Google provider in the Supabase dashboard (Sign In / Providers, Google) with the Google OAuth client he creates; the client ID and secret go only in that panel, never in the repo, a build session or a chat. Add these redirect URLs under URL Configuration: `https://abar.food/auth/callback`, and for previews `https://abar-web-*-tekmadev-8959s-projects.vercel.app/auth/callback` (the `*` covers each preview's branch part). Test a preview on its branch address, `abar-web-git-<branch>-tekmadev-8959s-projects.vercel.app`: a build's own address (`abar-<id>-tekmadev-8959s-projects.vercel.app`) does not match, so Supabase would send the diner back to the Site URL, abar.food. Then set `ABAR_GOOGLE_SIGN_IN=1` in Vercel (production, and previews to test there first). Vercel gives a changed variable only to deployments made after the change, so redeploy. Without the flag, `/auth/google` and `/auth/callback` answer 404 and the button is hidden. Google fills in the name and email; the diner still confirms a mobile number by text before the gift.
- **Google on an account that signed up with its number.** When a diner continues with Google and types a number that already has an account, the site texts that number's sign-in code and, once it is right, moves Google onto the number's account with a merge ticket (DATA_MODEL, "Linking Google to a phone account"). Nothing to set up for the web. The app's Profile "Connect Google" uses Supabase's manual linking, which needs **Allow manual linking** on in the Supabase dashboard (Authentication, Sign In / Providers): on for abar-dev since 2026-12-15, Shajeed. https://supabase.com/dashboard/project/iycyawpuhjfhrjacftup/auth/providers
- **Turning it off.** Remove `ABAR_GOOGLE_SIGN_IN` (Google button gone at once) or turn off the provider in Supabase. Signed-in diners stay signed in until their session ends.

### Ordering on the web

A diner who orders without signing in gets an anonymous session from the site's server (Supabase's "Allow anonymous sign-ins", above), kept in the same `abar_session` cookie. Signing in later with a number or Google moves their orders to the account (a merge ticket, as for Google).

- **Before ordering opens to the public:** set `ABAR_AUTH_FORWARD_IP=1` (above), so Supabase's limit on anonymous sign-ins (150 an hour per address) counts each diner's address, not Vercel's (Q68). The site's own limit is 60 an hour per address.
- **Anonymous sign-ins off:** a diner who is not signed in sees "Your order didn't go through", and Sentry gets "Anonymous sign-in: unavailable" (area `orders`). Signed-in diners can still order.
- **An order that does not show:** the order page reads the order with the diner's own session, so it says "We couldn't find this order" on another phone or browser, or after the diner signed out. Staff see every order on the Orders screen.

### Setting up an Orders screen

The Orders screen is `orders.abar.food` (on previews and in development, `/orders`). It is made for a tablet in landscape at the pass, plugged in.

1. On the tablet, open the address in Chrome (Android) or Safari (iPad). An owner or manager signs in with their mobile number and the texted code.
2. Choose the restaurant (when they run more than one), name the screen ("Kitchen", "Bar") and tap "Use this device as the Orders screen". The owner's own sign-in ends on the tablet; the screen gets a session of its own that stays signed in for 180 days and renews itself while it is used.
3. Tap anywhere once: browsers play the new-order chime only after a tap. The screen asks for it until then.
4. Add it to the home screen (Share, then Add to Home Screen; or Chrome's Install app). It opens full screen and keeps the display awake while it is open.

- **"Reconnecting..."** shows while the tablet is offline or the live link dropped; it reads every order it missed when it is back, and checks for news every 30 seconds in any case.
- **A tablet that was lost, sold or given away:** **Settings** in the dashboard, "Orders screens", **Sign out**. It stops showing orders within half a minute, when it next asks for them.
- **"This screen is signed out"**: someone signed it out, on the tablet or from the settings. "Set it up" starts again from step 1.
- **The domain:** `orders.abar.food` must be added to the Vercel project first (Q21). Until then use the preview address with `/orders`.

### Order alerts on guests' phones

The guest's phone gets a notification when the restaurant accepts their order, marks it ready or cancels it (DATA_MODEL, "Order alerts"). There is no switch: it works once the migration is approved, where `SUPABASE_SECRET_KEY` is set, which is Vercel production. Previews and development send nothing.

**Trying it.** On a phone with the app, allow notifications and place an order. Put the app in the background, then tap Accept and Mark ready on the Orders screen. App versions before 0.6.0 get an ordinary notification for a ready order; from 0.6.0 it rings.

- **Nothing arrives:** check that the phone allows notifications for Abar, then Sentry, area `order-alerts`. `InvalidCredentials`: Expo has no key to send with. Add the FCM V1 service account key (Android) or the APNs key (iPhone) to the app in Expo (`eas credentials`). `MismatchSenderId`: that key belongs to another Firebase project than the app's `google-services.json`.
- **Nothing in Sentry either:** see whether the account has a phone, without reading its token: `select platform, app_version, last_seen_at, disabled_at from public.push_tokens where user_id = '<account id>'`.
- **It arrives but does not ring:** the app is older than 0.6.0, or the guest changed the sound of "Order ready" in the phone's settings. An iPhone with its silent switch on does not ring.

### Reminders of rewards on guests' phones

Once a day, between 17:00 and 18:00 UTC (from noon in Toronto in winter, from one in summer), `GET /api/cron/reminders` gives the birthday and win-back gifts that are due (DATA_MODEL, "Birthday gifts" and "Win-back gifts") and tells guests with the app of them, that a gift can be used, or that a reward is about to end (DATA_MODEL, "Reminders"). Reminders work once migration `20270108090000` is approved, birthday gifts once `20270110090000` is, and win-back gifts once `20270115090000` is, where `CRON_SECRET` and `SUPABASE_SECRET_KEY` are set, which is Vercel production.

**Did it run?** In Vercel, open the project's **Schedules** page, then the **Cron Jobs** tab, and **View Logs** beside `/api/cron/reminders`. 200 is a normal day, also when nobody was to be told; `not_ready` in the answer means the migration still waits. 500: look in Sentry, area `reward-reminders`. What was not sent is tried the next day. `vercel crons run /api/cron/reminders` runs it at once, and sends to real guests whatever is due.

**Trying it.** On a phone with the app, allow notifications and have a reward that ends within a week and was given for two weeks or more. The notification comes with the next run, once. For a win-back gift, set one on the Rewards page, turn on that restaurant's notification offers on the app's account screen, and have a last visit there as many days ago as the gift says, with no other reward waiting.

- **Off for one restaurant:** its owner switches reminders off, or stops the birthday or win-back gift, on the dashboard's Rewards page. **Off for all of them, gifts too:** `insert into private.feature_switches (feature, enabled) values ('automations', false);` in the SQL editor. Deleting that row turns them on again.
- **How many went out:** `select template_key, status, count(*) from public.messages where scheduled_for > now() - interval '7 days' group by 1, 2;`

### Staff PINs, redeeming rewards and giving points

1. An owner or manager opens the Staff page (`dashboard.abar.food`, or `/dashboard/staff` on previews and with team access) and signs in with their mobile number and the texted code.
2. **Add a person** asks for a name and a PIN of 4 to 6 digits (**Pick one for me** suggests one). The PIN shows once after saving; nobody can read it again, only set a new one.
3. On the restaurant's Orders screen (set up as above), **Rewards and points** opens the redeem page (`/orders/redeem`). The staff member types their PIN, then types or scans the guest's code, checks what the reward gives and redeems it. Scanning needs the camera permission; typing always works.
4. **Give points** is for a guest who did not order with Abar. Staff scan the QR code in the guest's account (or type its 8 characters), type the bill before tax and tip, and give the points. What the guest ordered with Abar on the same visit comes off the bill, since it earns by itself.
5. The page locks after five minutes without use, when it is left, and with **Lock**.

- **"Too many wrong PINs":** the screen waits up to 15 minutes after 5 wrong PINs; the Orders screen keeps working. Another screen is not affected.
- **A wrong amount or the wrong guest:** **Undo** right after giving the points takes them back, for up to 10 minutes and while the guest has not used them.
- **"This visit already has a bill":** someone gave this guest points in the last 4 hours. **This is another bill** gives points for a second one.
- **Who gave which points:** the Staff page's activity shows every bill, its points and who typed it, also the ones taken back.
- **A restaurant that gives no points:** set `centsPerPoint` to 0 in the restaurant's `settings`; **Give points** disappears from its screen. The team's panel sets it, on the restaurant's page.
- **Someone left:** Staff page, **Remove**. Their PIN stops at once and what they did keeps their name. **Bring back** gives them a new PIN.
- **A forgotten PIN:** **New PIN** on the Staff page.

### Rewards for points

1. An owner or manager opens **Rewards** in the dashboard (`/dashboard/rewards`) and signs in as on the Staff page.
2. **Add a reward** asks what the guest gets, the price in points (1,000 to start with; the form says what a guest spends to get there) and how many days they have to use it. Optional: details, a minimum bill, only when they eat here, only on some days.
3. Guests pick a reward in the app. The points come off at once and they have a code, which staff redeem like any other reward; the screen says "Paid with 1,000 points".

- **Edit** changes the reward for guests who pick it from then on. Who already has it keeps what they picked.
- **Stop** takes it off the list at once. Guests who already have it can still use it. **Offer again** puts it back.
- **"A restaurant can offer 20 rewards":** stop offering one first.
- **How many points a guest earns:** `centsPerPoint` in the restaurant's `settings` (10 when not set: $1 is 10 points). There is no page for this yet (W2).
- **A guest picked the wrong reward:** points cannot be given back from a page yet (Q87).

### The team's panel

The panel for the people who build Abar is its own project, https://github.com/Tekmadev/abar-admin, on its own address. How it is kept safe: DATA_MODEL, "The team's panel". It never needs the secret key.

**The first owner, once,** after the migration has run. Shajeed does this in the Supabase dashboard; it never goes through a build session, and the email never goes in a repo, an issue or a chat.

1. Authentication, Sign In / Providers, Multi-Factor: the authenticator app (TOTP) is **enabled**.
2. Authentication, Users, **Add user**, Create new user: an email used only for this, not one that signs in to Abar as a guest or a restaurant, a long password from a password manager, and **Auto Confirm User** on.
3. SQL Editor, with that email and the name to show:

```sql
insert into private.team_members (user_id, role, name)
select id, 'owner', 'Your name' from auth.users where lower(email) = lower('you@example.com');
```

It must say that one row was added. Then sign in to the panel, scan its code with an authenticator app, and add a second authenticator on another device: Supabase has no recovery codes.

**The check against robots:** before Supabase's own check goes on, the panel needs `TURNSTILE_SITE_KEY`, or nobody can sign in to it ("Check against robots", step 5).

**Somebody else:** make their account as in step 2, then add them on the panel's Team page before they sign in.

**A lost phone:** sign in with the second authenticator, sign the lost device out on the Team page and remove its authenticator. With no authenticator left, Shajeed removes it in the SQL Editor (`delete from auth.mfa_factors where user_id = (select id from auth.users where lower(email) = lower('you@example.com'));`), and the next sign-in sets up a new one: change the password first.

**Withdrawals and erasing** on the panel change the row only. The other copies of a sign-up are still done by hand ("Withdrawals and deletion").

### Closing for a while, and deleting a restaurant

**Settings** in the dashboard (`/dashboard/settings`). On a phone it is the gear at the top.

- **Close for now** stops orders and welcome gifts; guests still see the menu. **Open again** is then the first thing on the page. An owner or a manager can do both.
- **Delete** is for the owner, who types the restaurant's name. "Guests are waiting for their orders" means that an order or a group's bill is still open on the Orders screen.

**A deleted restaurant** is hidden, not erased. To bring one back, check first that the person asking was its owner. This changes live data, so only with Shajeed's yes for that restaurant, and never from a build session on its own. Shajeed runs it in Supabase's SQL editor, with the restaurant's address in the first line:

```sql
do $$
declare
  v_slug text := 'bella-casa';
  v_id uuid;
  v_last jsonb;
begin
  select r.id, l.details into strict v_id, v_last
  from public.audit_log l
  join public.restaurants r on r.id = l.restaurant_id
  where l.action = 'restaurant.deleted' and l.details ->> 'slug' = v_slug
    and r.deleted_at is not null
  order by l.seq desc
  limit 1;

  update public.restaurants
  set deleted_at = null,
      slug = v_slug,
      status = (case when v_last ->> 'status' = 'draft' then 'draft' else 'paused' end)::public.restaurant_status
  where id = v_id;

  insert into public.restaurant_members (restaurant_id, user_id, role)
  select v_id, (m ->> 'user_id')::uuid, (m ->> 'role')::public.member_role
  from jsonb_array_elements(v_last -> 'members') m;
end $$;
```

It comes back closed, with its people, menu, codes, guests and points. The owner opens it again in the settings and sets the Orders screens up anew. Either all of it happens or nothing: an error about the address means that a newer restaurant has it (only possible for one that never opened), so give it another one.

### Test restaurants

A restaurant that is only for trying things out can take orders at any time, also at night (DATA_MODEL, "Test restaurants"). Its **Settings** in the dashboard then have a part "Testing" with the switch **Take orders at any time**. It is off at first. Switch it off again to see what guests see while the restaurant is closed.

Only a restaurant on the team's list has the switch, so no real restaurant can turn it on by accident. To put another one on the list, Shajeed runs this in Supabase's SQL editor, with the restaurant's address in it:

```sql
insert into private.test_restaurants (restaurant_id)
select id from public.restaurants where slug = 'bella-casa'
on conflict do nothing;
```

To take one off, which makes its opening hours count again at once: `delete from private.test_restaurants where restaurant_id = (select id from public.restaurants where slug = 'bella-casa');`

### Deleting an account

Guests delete their account themselves, in the app or at https://abar.food/delete-account (DATA_MODEL, "Deleting an account"). Nobody at Abar has to do anything, and nobody can bring an account back.

- **Before the app goes to the stores** the page must be open to everyone: Google Play asks for its address, and the app links to it. It opens with the launch switch (`ABAR_PRELAUNCH=0`). Set up the check against robots first (above), since the page texts codes. Google Play's Data safety form asks for this address too.
- **Someone who no longer has their number** writes to the contact address. Check first that it is them: they write from the email on the account, or know what only they can know, such as a recent order. Then Shajeed runs this in Supabase's SQL editor, with their number in it. An empty answer means it is done; a word is what stands in the way (DATA_MODEL). It cannot be undone.

  ```sql
  select private.erase_account(user_id) from public.guests where phone_e164 = '+14165550123';
  ```

- **"You run a restaurant on Abar":** the owner first deletes the restaurant in its settings, then the account.
- **After restoring a backup,** accounts deleted since that backup are back. There is no list of them, on purpose. Say so to whoever asks, and delete again on request.
- **Twilio** keeps the texts it sent, with their numbers, for as long as its own settings say.

### Menu chat

"Ask about the menu" on a restaurant's page. How it works, its limits and its evals are in `docs/AI.md`. It shows only when all of these hold: the chat's switch in the database is on, the restaurant is live, and its plan has `ai_menu_chat`; on the website also `ABAR_MENU_CHAT=1` in Vercel. The app and the `menu-chat` function follow the database switch alone.

**Turning it on, in this order.** Shajeed does the steps with a key; a build session never sees one.

1. Merge, then approve the database deploy (Actions, "Database deploy (abar-dev)").
2. The deploy token needs two more permissions if it is a scoped one: `edge_functions_read` and `edge_functions_write` (Supabase, Account, Access Tokens). A personal access token has them already.
3. Make a Claude API key in the Claude Console (https://platform.claude.com, API keys), in a workspace of its own with a monthly spending limit, such as $20. Name it `abar menu chat`.
4. Add it in Supabase: the Abar project, Edge Functions, Secrets, name `ANTHROPIC_API_KEY`.
5. Approve the function deploy (Actions, "Function deploy (abar-dev)"). It ends by checking that the function answers.
6. Make a second key for the evals, named `abar evals`, and add it in GitHub: repo Settings, Environments, `abar-dev`, Add environment secret, name `ANTHROPIC_API_KEY`.
7. Run the evals (Actions, "Menu chat evals", Run workflow, on `main`) and approve the run. Go on only if it says "May be released". Its report goes into `docs/evals/`.
8. In Vercel, Production: add `ABAR_MENU_CHAT=1` and redeploy. `SUPABASE_SECRET_KEY` and `CRON_SECRET` are there already for the lead form; the build stops without them.

The switch starts on (20270102090000_feature_switches), since the chat passed its evals and was switched on for the website on 2026-12-20.

**Turning it off, everywhere at once.** Supabase, the Abar project, SQL editor:

```sql
update private.feature_switches set enabled = false, changed_at = now() where feature = 'ai_menu_chat';
```

The website and the app stop showing "Ask about the menu" on the next page they load, and the function refuses every question at once, from anyone. `enabled = true` turns it back on. On the website alone: `ABAR_MENU_CHAT=0` and redeploy. If the database cannot be reached: delete or disable the API key in the Claude Console, and the chat says it cannot answer just now.

- **Every day** the keep-alive job also runs `menu_chat_upkeep()`: it deletes conversations after 90 days, and reports to Sentry (area `menu-chat-upkeep`) when a question cost more than $0.002 on average or when it fails. It runs while the lead form or the chat is on. If both are ever off for good, the last conversations still have to go: Supabase, SQL editor, `delete from public.chat_sessions;`.
- **What guests ask, without reading what they wrote:** `select outcome, topic, stopped_by, count(*) from public.chat_messages where role = 'assistant' group by 1, 2, 3 order by 4 desc`. Read questions themselves only to look into a complaint: they can hold health details.
- **"Abar couldn't answer just now" for everyone:** the function's log (Supabase, Edge Functions, `menu-chat`, Logs) says what failed and the HTTP status. 401: the API key is wrong or deleted. 429 or 529: Claude is busy, wait. 400 with a spending limit: raise it in the Claude Console.
- **An answer about an allergy looks wrong:** it comes from the dish's tags, so correct those first. Then add the question to `supabase/functions/menu-chat/evals/cases.ts`.

### Menu import

An owner's menu read from a PDF, photos or a spreadsheet. How it works, what it costs and how it is checked are in `docs/AI.md`, "Menu import". It is offered only with `ABAR_MENU_IMPORT=1` in Vercel.

**Turning it on, in this order.** Shajeed does the steps with a key; a build session never sees one.

1. Merge, then approve the database deploy (Actions, "Database deploy (abar-dev)").
2. The evals need the key `abar evals` in the GitHub environment `abar-dev` (Menu chat, step 6). Run them (Actions, "Menu import evals", Run workflow, on `main`) and approve the run. Go on only if it says "May be used". Its report goes into `docs/evals/`.
3. Make a Claude API key in the Claude Console (https://platform.claude.com, API keys), in a workspace of its own with a monthly spending limit, such as $20. Name it `abar menu import`.
4. In Vercel, Production: add it as `ANTHROPIC_API_KEY`, marked Sensitive, and add `ABAR_MENU_IMPORT=1`. Redeploy. `SUPABASE_SECRET_KEY` and `CRON_SECRET` are there already for the lead form; the build stops without them.

**Turning it off.** `ABAR_MENU_IMPORT=0` and redeploy. Menus already read stay as drafts. Faster, without a deploy: disable the key in the Claude Console, and an import ends with "try again later".

- **What it cost:** `select date_trunc('day', created_at) as day, count(*), sum(cost_cents) / 100.0 as dollars, round(avg(duration_ms) / 1000) as seconds from public.menu_imports group by 1 order by 1 desc`.
- **Files** go after 30 days, with the daily keep-alive job. It reports to Sentry (area `menu-import-upkeep`) when that fails. To delete one restaurant's files at once: Supabase, Storage, `menu-imports`, the folder with the restaurant's id.
- **An import failed:** `error` on its row says why, and Sentry (area `menu-import`) has more, never what the menu said. `busy`: Claude was busy or the key reached its limit; the owner can try again without sending the files again.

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
- Dev pages (`/dev/components`, and `/dev/opening-soon` with the lead form on and fictional business details) are on for previews and off in production. Where they are on, `/privacy` and `/terms` show in full; production shows them only while the lead form or `ABAR_LEGAL_PAGES` is on (below).
- **Before launch, abar.food shows only the opening-soon page**; previews show the real app, and the Abar team can see the real app on abar.food too with a team code (Team access before launch, below). To preview the page locally: `ABAR_PRELAUNCH=1 pnpm --filter @abar/web exec next start` after a build. To launch: add `ABAR_PRELAUNCH=0` to the Vercel production environment and redeploy production. Then delete `app/opening-soon` and `lib/routing/prelaunch.ts` in a follow-up PR, together with team access (below). Move the restaurant lead form (below) to its new home first if it is still on, and keep its keep-alive path (`/api/cron/keep-alive`) reachable without a redirect: Vercel's cron does not follow redirects.
- `apps/web/vercel.json` also holds the lead form's daily cron job (`crons`). Vercel runs cron jobs on the production deployment only.

### Team access before launch

While abar.food shows only the opening-soon page, the Abar team can open the whole site there: enter the team code once at `abar.food/access` and that browser sees the real app, on `abar.food` and its `dashboard.` and `orders.` addresses, for 30 days. On `abar.food` itself every area also opens by path, as on previews (`abar.food/orders` is the Orders screen, `abar.food/dashboard` the dashboard), so the team can test them before `orders.abar.food` and `dashboard.abar.food` point at the site (Q21). Everyone else still sees the opening-soon page. The page is linked from nowhere and asks search engines not to index it. It shows only what the real app shows after launch: it gives no access to data, sign-ins or the Supabase project. Vercel's own Password Protection is not on Hobby, and Vercel Authentication on production would hide the opening-soon page from everyone else too, so the app checks the code itself (Q52).

**Turning it on** (once):

1. Choose the team code: the password the team types at `/access`, any length (Shajeed chose a short one, Q52; a longer one is harder to guess). Then make the signing secret, which nobody types: at least 16 random characters from a password generator, never the same as the code. A password manager's generator works, or on your own computer:

   ```bash
   openssl rand -hex 32
   ```

   Keep both in your password manager.

2. In the Vercel project, Settings, Environment Variables: add `ABAR_TEAM_ACCESS_CODE` and `ABAR_TEAM_ACCESS_SECRET` for **Production only**, marked **Sensitive**. Never put them in the repo, an issue, a pull request or a chat. Previews do not need them: they already show the real app.
3. Redeploy production (Deployments, the latest production deployment, Redeploy). Vercel gives new values only to new deployments. The build stops with a message, and abar.food keeps the previous deployment, if only one of the two is set or the secret is shorter than 16 characters.
4. Open `abar.food/access`, enter the code and choose **Open the site**. The page now says access is on and lists what there is to test, each with its full address: the test restaurant's page (order there to see the welcome gift), setting up a new restaurant, the Orders screen, the Staff page, staff redeem and the opening-soon page as everyone else sees it. **Sign out on this device** is at the foot. The home page (`abar.food/`) is still a placeholder.
5. Optional: add `ABAR_TEAM_RESTAURANT_SLUG` for **Production** (not sensitive): the slug of the restaurant the team tests with, as in `abar.food/r/<slug>`. The list links to its page; without it, the list has only the parts that belong to no one restaurant (the Orders screen, the Staff page, staff redeem and the opening-soon page). A Vercel setting, not code, so no real restaurant's name sits in this public repo. Redeploy production after changing it.
6. Optional: add `ABAR_TEAM_TABLE_CODE` for **Production** (not sensitive): one of that restaurant's table QR codes, the eight characters after `abar.food/q/` (as printed under the code; case and dashes do not matter). The list then has a **Table QR code** link, which opens the menu with the table set, the way a diner's scan does. The restaurant's owner finds the codes with its tables. Redeploy production after changing it; a value that is not a QR code stops the build, and abar.food keeps the previous deployment.

**Each device** (phone, laptop, another browser) needs the code once. After 30 days the browser shows the opening-soon page again; enter the code again at `/access`. Private windows forget it when closed. The page needs JavaScript. A link opened on a device without the code (a table's QR code scanned on a phone, say) shows the opening-soon page, as for everyone; if the code is entered at `/access` within the hour, the device then goes on to that link instead of the list (`lib/access/return-to.ts`). Nothing on the public page changes.

**Wrong codes:** each IP address gets 5 tries in 15 minutes, and each running copy of the app 60 tries an hour; after that the page says to wait. The counts live in the app's memory, so they reset when Vercel starts a new copy: they slow guessing down but do not stop it, so a short code can be found by someone who tries hard enough. That would show them the unfinished site, nothing more: data stays behind sign-in and the database's rules. The secret is what stops anyone forging the cookie, so it must be random (16 characters or more) whatever the code is.

**Taking access away:** change `ABAR_TEAM_ACCESS_SECRET` (or the code) in Vercel and redeploy production. Every device is signed out at once and needs the new code. Do this when someone should no longer have access, or if the code may have been shared further.

**Turning it off:** remove both variables and redeploy production. `/access` then says team access is off, and old cookies no longer open anything.

**At launch:** with `ABAR_PRELAUNCH=0` everyone sees the real app and the code does nothing. Remove both variables, and delete `app/access`, `components/access`, `lib/access` and `lib/env/team-access.ts` (with their tests, `e2e/team-access.spec.ts` and the second server in `playwright.config.ts`) in the same follow-up PR that removes the opening-soon page.

### Google and AI assistants

How abar.food is found, by search engines and by the assistants that answer questions (ChatGPT, Claude, Perplexity, Copilot, Google's AI answers). There is no separate trick for the assistants: Google says that its AI answers need no special file or markup, and the others ask only that their crawlers may read the site (checked 2026-12-28; the pages are listed below).

What the site does by itself:

- **`/robots.txt`** lets every crawler in, the assistants' own included, and names the sitemap. It never names a page to stay out of: anyone can read it.
- **`/sitemap.xml`** lists the pages for search engines (`lib/search/site.ts`): the home page, and the legal pages where they are published.
- **A page that is not for search engines** says `robots: { index: false }`. `lib/search/search.test.ts` fails for a new page that does neither: decide, then add the line to the page or the page to the test's list. Previews on vercel.app are kept out by Vercel.
- **One address per page** (`alternates.canonical`), so `/opening-soon` counts as `/`, and a restaurant's page is one page whichever table's code led there.
- **Who Abar is**, as data on the home page (`lib/search/structured-data.ts`): the name Google shows above a result, the logo, what Abar is, Canada and the Instagram account.
- **"What is Abar?"** near the foot of the opening-soon page: one line and four questions, which is what assistants quote. Keep it true: change the words (`launchEn.about`) when what Abar does changes.

**Google Search Console** (Shajeed, once, after the change is on abar.food):

1. Open https://search.google.com/search-console, choose **Add property**, then **Domain**, and enter `abar.food`.
2. Copy the TXT record Google shows (`google-site-verification=...`). In Namecheap: Domain List, **Manage** next to abar.food, **Advanced DNS**, **Add new record**, type **TXT Record**, host `@`, and the copied text as the value. Leave the other TXT record (`v=spf1 ...`): the domain's email forwarding needs it.
3. Back in Search Console choose **Verify**. It can take up to two or three days before Google sees the record. Never remove it afterwards.
4. **Sitemaps**: enter `https://abar.food/sitemap.xml` and submit.
5. Paste `https://abar.food/` in the bar at the top and choose **Request indexing**. A page shows up after a few days to a few weeks, and Google promises nothing.

**Bing Webmaster Tools** (https://www.bing.com/webmasters) can take the property over from Search Console with **Import**. Its AI Performance report shows which pages Copilot quoted.

**At launch**, in the pull request that removes the opening-soon page: give the new home page its title, description and the "What is Abar?" words, add the live restaurants to the sitemap, and keep test restaurants out of both (OPEN_QUESTIONS 140).

Sources: Google's guide to its AI answers (https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) and to site names (https://developers.google.com/search/docs/appearance/site-names), OpenAI (https://developers.openai.com/api/docs/bots), Anthropic (https://support.claude.com/en/articles/8896518), Perplexity (https://docs.perplexity.ai/guides/bots) and Bing (https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a). Left out on purpose: `llms.txt`, which Google ignores and none of the others asks for, and FAQ markup, which Google stopped showing in May 2026.

### At release: Vercel Pro and a private repo

Shajeed's decision (Q8, Q34): until the app is released and paying restaurants start, Vercel stays on Hobby and the repository stays public, with every public-repo rule in force. At release, both change together:

1. Move the Vercel project to Pro. Cron jobs can then run more often than once a day, at the scheduled minute.
2. Make `Tekmadev/abar-web` private, and check what that changes:
   - **GitHub Actions minutes.** Private repositories get a limited number of free minutes on GitHub's free plan, and this repo's CI is heavy (end-to-end tests on four browser profiles, Lighthouse). Choose a paid GitHub plan or a lighter CI (for example, the full browser matrix only on `main`) before switching.
   - **Secret scanning and push protection** on a private repository may need a paid GitHub feature. gitleaks keeps running in CI either way.
   - **Vercel:** check that previews and production still build from the private repository.
   - **GitHub Packages:** check that publishing `@tekmadev/abar-shared` and the app repo's read access ("Manage Actions access") still work.
3. Revisit the single Supabase project (Q45): decide whether development moves to its own project, and move the project that holds real data to Supabase Pro if the free plan's pausing or lack of backups has been a problem (Q30).

## Restaurant lead form

The pre-sign-up form on the opening-soon page, the privacy notice at `/privacy` and the terms of use at `/terms`. The form is off unless `ABAR_LEAD_FORM=1`. With the switch on, the build stops and lists what is missing until everything below is in place. The two legal pages follow the switch on abar.food until go-live: while the form is off they say they are being finalised, and the build that turns the form on publishes them (`apps/web/lib/legal/page-view.ts`). At go-live `ABAR_LEGAL_PAGES=1` joins the switch and stays for good, so the pages stay published whenever the form is off later: the company still holds the leads, and the privacy notice, the privacy contact and the terms those leads accepted must stay on the website. Wherever the pages are published, the opening-soon page links to both at its foot. Previews and development always show them in full.

Leads are stored in the one hosted Supabase project (Q45), which is on Supabase's free plan (Q30), and Vercel is on Hobby (Q34). The free plan has no backups and pauses an idle project, so the form has a daily keep-alive job, and an admin exports the table now and then. Each new restaurant gets one confirmation email. Emails to the Abar team are optional and off for now (Shajeed's choice, 2026-12-12): with `ABAR_LEAD_NOTIFY_EMAIL` set, the team also gets a copy of every lead (a backup copy) and, when the database cannot be reached, the lead itself instead. See "Free plan: pausing, keep-alive and backups" below.

### Turning it on, in this order

1. **The project.** Leads go to the one hosted project (Q45), so from go-live it holds real personal data. Read "Rules for the hosted project" (Supabase, above) again, and check in the dashboard that the project is active, not paused (Free plan, below).
2. **Lead tables.** The lead migration, `20261212200000_restaurant_leads.sql`, reaches the project through the existing deploy job (`.github/workflows/db-deploy-dev.yml`) once this branch merges into `main`. Shajeed approves the run (GitHub, Actions, Database deploy, Review deployments); nothing is applied by hand. Then check in the dashboard (Table Editor) that `restaurant_leads` and `lead_submission_attempts` exist, and in the SQL Editor that `select public.lead_keep_alive();` answers `0`.
3. **Vercel environment variables.** The form's switch and secrets go in Production only, never Preview or Development; mark the secret ones Sensitive. The Supabase integration in Vercel may already have added variables for this project, such as its URL and publishable key. Check the names in the project's Environment Variables before adding anything: the app reads only `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`, so keep a variable that already has one of these names (with the right value) rather than add a second one. Variables under other names are never read by the app. If the integration put secret ones in Preview or Development (a secret or service role key, a JWT secret, a database URL or password), every preview build can read them, whatever branch it builds: take them out of those environments.
   - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` of the hosted project. The URL is `https://<project ref>.supabase.co` with nothing after it; the build refuses anything else. Both are publishable, so they may stay in Preview and Development too.
   - `SUPABASE_SECRET_KEY`: a new secret key (`sb_secret_...`) of the hosted project, made for the form in Project Settings, API Keys, and named for it (for example `web-lead-form`), so it can be revoked alone. Never reuse a key made for something else: if the integration already set this variable, give it the form's own key in Production and take it out of Preview and Development. The app sends it only in the `apikey` header, from server code.
   - `ABAR_LEAD_IP_SECRET`: at least 32 random characters, for example the output of `openssl rand -hex 32`. It keys the HMAC of visitor IP addresses for the rate limit.
   - `CRON_SECRET`: at least 32 random letters and digits, for example the output of `openssl rand -hex 32`. Vercel sends it as `Authorization: Bearer <CRON_SECRET>` when it calls the keep-alive job; the job answers 401 without it. Paste it without spaces or line breaks (the build refuses them). Required while the form is on.
   - `RESEND_API_KEY` (Sensitive) and `ABAR_EMAIL_FROM` (`Abar <hello@abar.food>`): both or neither; the build refuses one without the other. With both, each new restaurant gets one confirmation email, with replies going to the contact email in `business.ts`. With neither, the form stores leads and sends nothing.
   - `ABAR_LEAD_NOTIFY_EMAIL`: optional, and not set for now (Shajeed's choice, 2026-12-12). It needs the two above. Set, it sends the Abar team a copy of every lead (a backup copy, since the free plan has none) and, when the database cannot be reached, the lead itself, so the person sees the thank-you instead of the error. Each of these emails holds every detail the person gave (restaurant name, contact name, email, phone, city, news opt-in, time and page) and the consent proof, so that mailbox holds personal data: use one only the Abar team can open, with two-factor sign-in. Before setting it, check that the privacy notice still covers it (`privacy.collectBody` says the team may get a copy).
   - **Email (Resend).** Shajeed verified the root domain `abar.food` in Resend on 2026-12-12 (not a subdomain), so `ABAR_EMAIL_FROM` is `Abar <hello@abar.food>`. Make `RESEND_API_KEY` a key with sending access only, limited to `abar.food`. The domain's DNS is at Namecheap, which also runs email forwarding for `abar.food` addresses (its MX records on the root). Resend's records sit on their own hosts beside it (`send` and `resend._domainkey`). If `abar.food` has no DMARC record yet, add a TXT record on `_dmarc` with `v=DMARC1; p=none;`. In Resend, keep open tracking and click tracking off for `abar.food`: the confirmation email has no tracking, and its links must stay plain links to abar.food. The free plan sends up to 100 emails a day; the database lets in at most 200 leads a day (Q38), so on a very busy day some confirmations fail. Those failures reach Sentry (area `lead-form`); the leads are still stored. **Never switch Namecheap's Mail Settings to Custom MX without checking first:** that replaces the forwarding MX records and stops mail to `abar.food` addresses from being forwarded.
4. **Vercel WAF rate-limit rule** (project Firewall, Configure, New rule): if the request method is POST and the path is `/` or `/opening-soon`, rate limit with a fixed window of 10 minutes and 30 requests per IP address. Hobby allows one rate-limit rule per project, with a window of up to 10 minutes, which is enough. Set the action to **Deny** before the form is switched on: while the database is unavailable, this rule is the only per-IP limit at the network in front of the "not saved" email (Free plan, below). A Log-only period before go-live shows nothing, because nobody sends the form yet; watch the firewall log in the first weeks instead. The form posts to the page address, and abar.food serves the page at `/`, so both paths are needed. Keep the rule well above the database's own limit of 5 submissions per IP in 10 minutes (Q38): when the database says no, the person sees why and an email address to write to instead, but when the WAF says no they get only the generic "couldn't send" message. The WAF is for floods that should not reach the app at all; people correcting a typo, or sharing one office or mobile network address, must reach the database's limit first. If the log shows real visitors near 30, raise it rather than lower the database's limit. Never let a firewall rule match `GET /api/cron/keep-alive`: Vercel says a WAF rule that matches a cron request blocks it before it reaches the function.
5. **Business details** in `packages/shared/src/business.ts` are in (Q31): Tekmadev Innovations Inc., 17 Steven St, Hamilton, ON L8L 5N2, Canada, abar@tekmadev.com, and Kasi Shajeedul Islam as the person responsible for privacy. Check that they are still right before go-live. The repo is public, so use only details the business publishes anyway. The consent wording is recorded with a hash of the exact text shown, so for the consent statements a changed detail needs nothing more: new leads simply carry the new hash. The privacy notice and the terms of use show the details too, and a lead records only their versions, so once leads exist a changed detail also needs a new version and "Last updated" date for each page that shows it (`LEGAL_VERSIONS` and `LEGAL_TEXT_SHA256` in shared `legal.ts`; `legal.test.ts` fails until they are there).
6. **Lawyer review** of the consent statements (copy keys `leads.consent.invite` and `leads.consent.news`), the required box that accepts the terms and the notice (`leads.acceptTerms.*`), the notice (`privacy.*`), the terms of use (`terms.*`), the retention period (Q32) and the lead emails (Q31). A preview deploy shows the notice and the terms with the real details at `/privacy` and `/terms`; if a detail were missing, previews and development would show `[missing: ...]` in its place. Changes from the review can keep the current versions in `LEGAL_VERSIONS` (shared `legal.ts`) as long as no lead has been collected; update the text hash in `LEGAL_TEXT_SHA256` there. Then, in the last pull request before the switch goes on, set `LEGAL_VERSIONS_IN_USE = true` in `legal.ts`: from then on CI refuses a change to the text of any version already merged (`scripts/check-versioned-text.mjs`). A change to a consent statement always takes a new version in `LEAD_CONSENT` (shared `consent.ts`), with its new hash; CI refuses new wording under a merged version.
7. **French copy for the form, the privacy notice, the terms of use and the emails, reviewed by a fluent speaker.** Quebec is in scope at launch (Q36): French versions of `/privacy` and `/terms` are required before go-live. The French site and its language switch come in their own step (shared package 0.3.0).
8. **Script budget with the form on:** build with the form on and run `pnpm lhci`; `/opening-soon` must stay under 170 KB of scripts. With the real business details in place, locally: `ABAR_ENABLE_DEV_PAGES=1 ABAR_LEAD_FORM=1 NEXT_PUBLIC_SUPABASE_URL=https://exampleref.supabase.co SUPABASE_SECRET_KEY=sb_secret_example ABAR_LEAD_IP_SECRET=$(openssl rand -hex 32) CRON_SECRET=$(openssl rand -hex 32) pnpm --filter @abar/web build`, then `pnpm lhci`. Placeholders are enough: the build only checks their format, and Lighthouse never sends the form. CI checks the same page with fictional details at `/dev/opening-soon` on every pull request; this step checks the build that will go live. Measured on the branch that added the form: 161.4 KB.
9. **Switch on:** add `ABAR_LEAD_FORM=1` and `ABAR_LEGAL_PAGES=1` to Production and redeploy production. `ABAR_LEGAL_PAGES` is never removed after this, whatever happens to the form. Check that abar.food/privacy and abar.food/terms now show the whole pages, not "being finalised", and that the opening-soon page links to both at its foot. Then send one lead with your own details: check it in the table (below), check the confirmation email in your inbox (in Gmail, Outlook and Apple Mail if you can, in light and dark mode), then delete the row (Withdrawals and deletion, below). The next day, open the project's **Schedules** page in Vercel, then the **Cron Jobs** tab, and check with **View Logs** that `/api/cron/keep-alive` answered 200 (`vercel crons run /api/cron/keep-alive` runs it right away instead of waiting a day).

### Free plan: pausing, keep-alive and backups

- **Keep-alive.** `apps/web/vercel.json` has a cron job that calls `GET /api/cron/keep-alive` once a day (`0 9 * * *`, UTC; on Hobby it runs at any time within that hour, and Vercel does not retry a failed run). With the form, the menu chat or the menu import on and the right `CRON_SECRET`, the route runs `lead_keep_alive()` (the number of leads of the last 24 hours) through PostgREST with the secret key and answers 200. Without the right secret it answers 401 and touches nothing; with all three off it answers 404 and does nothing. The daily upkeep of the menu chat and the menu import runs after it (both above). When the database cannot be reached it answers 503 and reports to Sentry (area `lead-keep-alive`); any other failure answers 500 and is reported. Supabase does not promise that this traffic prevents pausing, so the safeguards below still matter.
- **When the database is unavailable** (no answer, a timeout, or an HTTP 5xx such as the 540 of a paused project), no confirmation email goes out. With `ABAR_LEAD_NOTIFY_EMAIL` set, the form emails the whole lead there before it answers, with the subject "New restaurant lead (not saved, database unavailable): ...", and if that email is sent, the person sees the normal thank-you. Otherwise (no team address, which is the setup for now, or the email failed), they see "We couldn't send your details" with what they typed still in the form and the contact email to write to instead. Each failure is reported to Sentry (area `lead-form`) without personal data. A refusal from the database (a rate limit, invalid data) is never emailed, and neither is a form that fails validation.
- **Limits on the "not saved" email** (only with `ABAR_LEAD_NOTIFY_EMAIL` set). The database's limits (5 per IP in 10 minutes, 20 per IP a day, 500 attempts and 200 leads a day) run inside `submit_restaurant_lead()`, so **none of them applies while the database cannot be reached**, and a burst of requests can make the database too slow to answer in time even when it is up. The email therefore has its own limits (`apps/web/lib/leads/backup-limit.ts`): 5 per IP in 10 minutes, and 20 an hour and 50 a day for each server instance, whoever sends them. Past a limit, nothing is emailed and the person sees "We can't take your details right now" with the contact address. The counts live in each instance's memory, so a new instance starts from zero: they bound a flood but do not stop it. What else bounds it: the WAF rule (step 4, 30 POSTs per IP in 10 minutes) and Resend's sending quota. Once that quota is used up, every email fails, the confirmations, the new-lead emails (the backup copies) and the "not saved" ones alike, so real visitors then get the error message. If the mailbox fills with "not saved" emails, or Sentry shows a flood of `lead-form` errors: check that the WAF rule is on **Deny** (lower its limit for the time being if needed), or turn the form off (Rotating and turning off; `ABAR_LEGAL_PAGES` stays on, so the legal pages stay published), then resume the project.
- **Resuming a paused project.** Sign in to the Supabase dashboard, open the project and use the restore (resume) button on its page; it takes a few minutes. Supabase keeps a paused free project restorable for a limited window (one year at the time of writing). Then add any leads that arrived by email only (below), and check the next keep-alive run.
- **Backups.** The free plan has none, and with no team address the table is the only place a lead lives (with a team address, every lead is also in its new-lead email or its "not saved" email). So export `restaurant_leads` from the Table Editor as CSV about once a week while leads are coming in (otherwise once a month), before approving a deploy run whose migrations touch the lead tables, and before any other risky change. Keep the export only in your password manager or another encrypted place, never in this repo, an issue, a chat or a shared drive. Keep only the latest export, and treat it like the table: a deletion or withdrawal applies to it too. If the project is ever lost, rebuild the table from the latest export, plus the team's emails newer than it if a team address was set; leads newer than the export are otherwise lost. Before re-adding any lead from a copy, check that it was not withdrawn (Withdrawals and deletion, below).

### Leads that arrived by email only

Only with `ABAR_LEAD_NOTIFY_EMAIL` set. A "not saved, database unavailable" email means the database could not be reached, so the lead may or may not be stored (a timeout can still have stored it). Once the database is back, in the project's SQL Editor:

1. Check whether it is there: `select id, created_at from public.restaurant_leads where lower(email) = lower('<Email from the email>');`. If a row comes back, stop: the lead was saved after all.
2. Check that it was not withdrawn: its emails are not under the mailbox's **Withdrawn** label, and no withdrawal request for that address is waiting. If it was withdrawn, still add it, with `withdrawn_at` set to the time of the withdrawal, so it is never contacted.
3. Add it with the details from the email, keeping the time it was sent, the consent proof and the accepted versions ("Terms accepted", "Privacy notice accepted") exactly as written there (`null` for a phone or city that was not given, and for both news values when news was "no"; `null` for `withdrawn_at` unless step 2 found a withdrawal):

```sql
insert into public.restaurant_leads (
  restaurant_name, contact_name, email, phone, city, locale, source_path,
  invite_wording_version, invite_wording_hash,
  news_opt_in, news_wording_version, news_wording_hash,
  terms_version, privacy_version,
  created_at, notified_at, withdrawn_at
) values (
  '<Restaurant>', '<Contact>', '<Email>', '<Phone>', '<City>', '<Language>', '<Page>',
  '<invitation version>', '<invitation SHA-256>',
  <true or false>, '<news version>', '<news SHA-256>',
  '<terms version>', '<privacy notice version>',
  '<Sent>', now(), null
);
```

Never paste the lead into an issue, a pull request, a chat or this repo while doing this.

### Reading leads

The web app's secret key cannot read leads: the service role may only add a lead, read its id and dates, set `notified_at` and count the last day's leads. Shajeed reads them as an admin in the project's dashboard, in the SQL Editor (it runs as `postgres`) or the Table Editor. Build sessions never run this; they read counts only (Rules for the hosted project).

```sql
select created_at, restaurant_name, contact_name, email, phone, city, news_opt_in,
  terms_version, privacy_version, utm_source, utm_campaign, referrer_host, device_class,
  browser_language, withdrawn_at
from public.restaurant_leads
order by created_at desc;
```

Where leads come from, in counts only (build sessions may run this one, since it holds no lead details):

```sql
select coalesce(utm_source, referrer_host, 'direct') as came_from, utm_campaign, device_class,
  count(*) as leads
from public.restaurant_leads
group by 1, 2, 3
order by leads desc;
```

To tag a link in a post, an email or an ad, add campaign tags to it, for example `https://abar.food/?utm_source=instagram&utm_medium=social&utm_campaign=launch`. Use lowercase letters, digits, `-` and `_`; the form keeps a tag only if it fits that pattern (DATA_MODEL, Restaurant leads). The same tags show in PostHog's page views, and the form's steps (opened, started, sent, result) are in PostHog as `lead_form_*` events (ANALYTICS).

With a team address set, leads with `notified_at` still empty after a few minutes are ones whose new-lead email failed (the error is in Sentry); without one, `notified_at` always stays empty. The confirmation email leaves no mark on the row: a failed one shows only in Sentry (area `lead-form`) and in Resend's email log. The emails in the `ABAR_LEAD_NOTIFY_EMAIL` mailbox, if one is set, are copies of the leads, not a place to work from. Never copy leads into issues, pull requests, chats or this repo.

### Withdrawals and deletion

Every copy of a lead counts: the row, its emails in the `ABAR_LEAD_NOTIFY_EMAIL` mailbox if one is set (search for the email address) and any CSV export. Resend also keeps a log of the confirmation it sent (the address and the email) for as long as its plan keeps logs; the privacy notice names Resend as a provider.

- **Withdrawal** (Q33), until the email step brings an unsubscribe link: `update public.restaurant_leads set withdrawn_at = now() where lower(email) = lower('<their email>');`. Never contact a lead with `withdrawn_at` set. The copies carry no such mark, so mark them too: move the lead's emails in the mailbox to a label named **Withdrawn**, and replace the CSV export with a fresh one (it then shows `withdrawn_at`). If the update changed no row, the lead may exist only in a "not saved" email: moving that email to **Withdrawn** is then the only record, and it keeps the lead from being re-added as contactable (Leads that arrived by email only).
- **Deletion on request:** `delete from public.restaurant_leads where lower(email) = lower('<their email>');`, then delete the lead's emails from the mailbox (and its trash) and replace the CSV export with a fresh one. It cannot be undone: the free plan has no backups.
- **Access or copy request** (the notice promises an answer within 30 days, at no cost): check the request comes from the lead's own email address (or ask them to write from it), then run `select * from public.restaurant_leads where lower(email) = lower('<their email>');` in the SQL Editor and send them the row as CSV or JSON, plus any of their emails held in the team mailbox. A correction is an `update` of the fields they name. Record the date of the request and of the answer in the mailbox.
- **Retention** (Q32): once a month, until a scheduled job exists, delete leads of restaurants that did not join: `delete from public.restaurant_leads where created_at < now() - interval '24 months';`, and delete lead emails older than 24 months from the mailbox.
- `lead_submission_attempts` holds only HMACs of IP addresses (IPv6 by /64). Each new submission removes rows older than two days, but nothing does while no one submits, so in the same monthly pass run `delete from public.lead_submission_attempts where created_at < now() - interval '2 days';`. The privacy notice promises they go "usually after two days, and always within a month": skipping the monthly pass breaks that promise.

### If personal data leaks

The privacy notice promises to tell people and the privacy authorities when a breach creates a real risk of serious harm. If leads (or the secret key, database password or team mailbox) may have reached someone who should not have them: rotate what leaked first (below), then record what happened, when, which leads and what was done, and keep that record for at least 24 months (PIPEDA requires a record of every breach). Where there is a real risk of significant harm, report it to the Office of the Privacy Commissioner of Canada and, for leads in Quebec, to the Commission d'accès à l'information, and email the people affected, as soon as possible. Ask a lawyer before deciding there is no such risk.

### Changing the privacy notice or the terms

Leads accepted `privacy-2026-12` and `terms-2026-12`, so a change to either page needs a new version and "Last updated" date (`legal.ts`; CI refuses otherwise). The notice promises that a change affecting how information already given is used is emailed to the people concerned before it applies: send that email to every lead without `withdrawn_at` before the new version goes live.

### Rotating and turning off

- `SUPABASE_SECRET_KEY`: create a new secret key in the project, put it in Vercel, redeploy, then delete the old key.
- `ABAR_LEAD_IP_SECRET`: replace it in Vercel and redeploy. Per-IP counts start again because old hashes no longer match; nothing else changes.
- `CRON_SECRET`: replace it in Vercel and redeploy. A deployment keeps the value it was built with, and Vercel sends the copy of the deployment that serves production, so the job keeps working through the change. Check the next run's log for a 200.
- `RESEND_API_KEY`: create a new key in Resend, put it in Vercel, redeploy, then revoke the old one.
- **Off:** set `ABAR_LEAD_FORM=0` (or remove it) in Production and redeploy. The form disappears and stored leads stay. A form still open in a browser gets the "couldn't send" message. The keep-alive job keeps running and answers 404, so the free project may pause again. Leave `ABAR_LEGAL_PAGES=1` as it is: `/privacy` and `/terms` stay published, with the links at the foot of the opening-soon page, because the company still holds the leads and the pages say how it handles them and who to contact. Removing it would send both pages back to "being finalised".

## If a secret is committed

1. **Rotate it first**, at the provider (Supabase, Twilio, Sentry, PostHog, Anthropic, Vercel, GitHub). Removing the commit is not enough: the repo is public and the secret must be treated as known.
2. Update the new value in Vercel, Supabase function secrets or GitHub Actions secrets.
3. Remove the value from the code and from history if practical.
4. Add a line below: date, what leaked, when it was rotated, who did it.

### Secret incidents

None.

## If CI's secret scan fails

Read the finding (`gitleaks` prints the file, line and rule, with the value redacted). If it is a real secret, follow the steps above. If it is a false positive in a generated file, add the path to the allowlist in `.gitleaks.toml` in the same pull request, with a comment.

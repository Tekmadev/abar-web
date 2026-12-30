# Data model

The database behind Abar: every table, column, enum, index, trigger and row level security policy. The agreed starting point was section 7 of the build plan; this file describes what the migrations in `supabase/migrations` actually build, and is kept in sync with them. The reference part at the end is generated from the migrations.

## Conventions

- Names are snake_case. Every table has `id uuid primary key default gen_random_uuid()`, and `created_at` and `updated_at` where rows change (an `updated_at` trigger keeps it current). Append-only tables have `created_at` only, plus a `seq` identity column to order rows written in the same instant.
- Money is integer cents (`*_cents`), never floats. The currency is on the restaurant (`CAD`).
- Times of day are Postgres `time`; days of the week are `0` (Sunday) to `6`. A window whose end is earlier than its start runs past midnight and belongs to the day it opened.
- Every restaurant-scoped child row carries `restaurant_id`, and foreign keys are composite (`(x_id, restaurant_id)`), so a row can never point at another restaurant's data, whatever a client sends.
- Codes (reward codes, table QR codes, referral codes) use a 30-character alphabet: Crockford base32 without `0 1 I L O U`. Reward codes are 6 characters, unique among active rewards of a restaurant, made by `private.random_code()` from a cryptographic random source. They are shown as `ABC-123` and encoded in QR codes as `abar://redeem/<code>`.
- JSON columns have a Zod schema in `@tekmadev/abar-shared/schemas` that server code validates before writing, and a database check that the value is the right JSON type. JSON that mirrors rows (RPC output, order snapshots) uses snake_case keys like the columns; configuration documents (theme, settings, automation config, reward rules, item extras, import results) use camelCase keys.

| Column                                               | Shared schema                                               |
| ---------------------------------------------------- | ----------------------------------------------------------- |
| `restaurants.theme`                                  | `RestaurantTheme` (5 colors, each text pair at least 4.5:1) |
| `restaurants.hours`                                  | `OpeningHours`                                              |
| `restaurants.settings`                               | `RestaurantSettings`                                        |
| `menu_items.extras`                                  | `MenuItemExtras`                                            |
| `menu_imports.result`                                | `MenuImportResult`                                          |
| `rewards.rules_snapshot`                             | `RewardRules`                                               |
| `automations.config`                                 | `AutomationConfigs[kind]`                                   |
| `order_items.variant_snapshot`, `modifiers_snapshot` | `VariantSnapshot`, `ModifiersSnapshot`                      |
| `get_restaurant_profile()`, `get_published_menu()`   | `RestaurantProfile`, `PublishedMenu`                        |

## Security model

The review of the whole site, risk by risk, is in `docs/SECURITY.md`.

- **Default deny.** Default privileges in `public` are revoked from `anon` and `authenticated`. Every table has row level security on, and clients get only the table or column privileges listed in the migration for that table. Signed-in people write directly only to: a restaurant's details, a draft menu's name, a dish's photo, opening hours of sections, their own `guests` row, and deletes in drafts, of their phones and of their recent restaurants. `010_privileges` holds the exact list (migration `20261231090000_least_privilege`); a new direct write needs a reason a function cannot serve. Columns that hold secrets (`staff.pin_hash`, `devices.device_token_hash`, `printers.poll_secret_hash`) are never granted to clients.
- **Members.** `private.is_member(restaurant_id, roles default {owner,manager})` is a security definer helper used by every owner and manager policy that writes, and by the functions. Read policies compare the row with `(select private.my_restaurant_ids())` and `(select private.my_guest_id())` instead: those are looked up once per query and let Postgres use the indexes, where a helper called with the row's own column runs once for every row of the table. Where guests and members both read a table, one policy covers both (`330_faster_reads`). Owners manage the member list; a restaurant always keeps at least one owner (`keep_one_owner` trigger).
- **Guests** read and update their own `guests` row (not the phone number, which comes from the verified sign-in) and read their own restaurant relationships, rewards, points, consents, referrals, orders and ratings. Owners never read the `guests` table directly; guest lists for the dashboard come through server functions in W7.
- **Public.** `anon` can select only `tags`, and execute only `get_restaurant_profile(slug)`, `get_published_menu(slug)` and `unregister_push_token(token)`. The first two are security definer functions that return safe columns of live and paused restaurants (members also see their drafts), published menus only, and owner-confirmed tags only. The third only disables a push token the caller already knows.
- **Anonymous sessions.** Supabase anonymous sign-in (browsing in the app before claiming) gives the role `authenticated`, so every policy keyed on `auth.uid()` treats an anonymous session like any account: it sees its own orders and push tokens and nothing else. Functions that need a real account check both the JWT `is_anonymous` claim and `auth.users.is_anonymous` (`private.require_user`), so a token issued before the account was linked to a phone cannot slip through.
- **Staff and devices** have no table access. An Orders screen is an anonymous Supabase session that an owner or manager paired with the restaurant (`devices.auth_user_id`, see The Orders screen); it reads and moves its restaurant's orders only through `get_orders_board` and `set_order_status`. It redeems rewards only while a staff member has unlocked it with their PIN (see Staff and redeeming). `private.staff_unlocks` holds who that is; no client can read it.
- **Server-only writes.** `consents`, `points_ledger`, `redemption_attempts`, `order_events` and `audit_log` are append-only: a trigger refuses every update and delete, and clients cannot insert. An admin function can lift the guard for one transaction by setting `abar.allow_append_only_change`. `consent_wordings` is immutable the same way, and only migrations add to it. Rewards, orders, order items, messages, print jobs and chat logs are also written only by server code. `consent_wordings`, `merge_tickets` and the chat logs have no client access at all.
- **Restaurant leads** (`restaurant_leads`, `lead_submission_attempts`) have no client access at all, and even the service role reaches them only through three functions, with the few column privileges those functions need (see below).
- **Helpers** live in the `private` schema, which clients can use but not change. Security definer functions pin `search_path = ''`.
- **Client or server.** Triggers treat a write as a client write when it runs as `authenticated` or `anon`. Server code (service role) can do what clients cannot, such as stamp an AI tag source.

### Menu rules the database enforces

- Diners only ever see the published version of a menu. One published and one draft menu per name per restaurant.
- Published menus are read-only for owners (`guard_live_menu` trigger on sections, items, variants, modifier links and tags), except an item's `is_available` and `sold_out_until`, so "sold out today" works on a live menu. Editing happens on a draft, and publishing writes it into the live menu (see Editing and publishing a menu).
- An item with variants has exactly one default variant (checked at commit).
- `item_tags`: anything an owner writes is stamped `source = owner` with who confirmed it and when. Only confirmed tags reach diners or the AI; an item with unconfirmed allergen tags is flagged `allergens_unconfirmed`, and diners see "Ask staff".

### Order rules the database enforces

- `daily_number` restarts at 1 every local day per restaurant (in the restaurant's time zone), assigned by a trigger from `private.order_counters`.
- Status moves only `new -> accepted -> preparing -> ready -> served` (accepted may skip to ready), and any active order can be cancelled. Prices, items and the restaurant of an order never change after it is placed. Every insert and status change writes an `order_events` row with the actor.
- `line_total_cents = unit_price_cents * quantity` on every order item.

### Rewards and points

- `points_ledger` is the source of truth; `guest_restaurants.points_balance` is kept in step by a trigger and can never go below zero.
- `rewards.rules_snapshot`, `title` and `description` copy the offer's rules and words at issue time, so editing an offer never changes a reward a guest already holds.
- Points follow spending (Shajeed, 2026-12-18): one point for every `restaurants.settings.centsPerPoint` spent before tax and tip, 10 cents when the restaurant has not set it, so $1 is 10 points; 0 gives none. A served order earns its points once, and so does a bill staff type after scanning the guest's account code (see Staff and redeeming). Redeeming a reward earns none. Guests spend them on the rewards the restaurant sets (see Rewards for points).
- Every redemption attempt, successful or not, is recorded in `redemption_attempts` for rate limiting and abuse checks.
- `current_consents` (a security invoker view) gives the latest consent per guest, restaurant and channel.

### Restaurant leads

Restaurants can pre-sign up on the opening-soon page before launch, so Abar can later email them an invitation into onboarding. Leads are real personal data. There is one hosted project (Q45 in `docs/OPEN_QUESTIONS.md`), so these tables hold real leads there once the form is switched on (Vercel Production only); local databases and CI hold only fictional test rows.

- `restaurant_leads` holds one row per email, unique without regard to case (`restaurant_leads_email_key` on `lower(email)`). Names, email, city and the source page are stored trimmed, with the same limits as `RestaurantLeadInput` in `packages/shared/src/schemas/leads.ts`. Phone numbers are E.164. `locale` is `en` or `fr`. `source_path` is a path only, never a query string.
- Proof of express consent (CASL): `invite_wording_version` and `invite_wording_hash` (SHA-256, hex, of the exact invitation wording shown above the send button), `source_path` and `created_at`. News and offers are a separate, optional purpose: `news_wording_version` and `news_wording_hash` are set exactly when `news_opt_in` is true.
- `terms_version` and `privacy_version` (required) say which terms of use and privacy notice the person accepted with the form's required box, such as `terms-2026-12` and `privacy-2026-12`. The server action sets them from `LEGAL_VERSIONS` in `packages/shared/src/legal.ts`, never from what the browser sends. Checks hold each to that form (the page, a year and a month), so a swapped or made-up value is refused; `schema-sync.test.ts` keeps `LEGAL_VERSIONS` inside them.
- Where the lead came from, all optional and filled in by the server only when it can tell (`apps/web/lib/leads/attribution.ts`): `utm_source`, `utm_medium`, `utm_campaign`, `utm_term` and `utm_content` (the campaign tags of the page's address, lowercased, at most 100 characters, no space at either end; a tag with seven digits in a row is dropped, in case it is a phone number), `referrer_host` (the host name of the site that sent the person, never its path, an IP address or Abar's own domain), `device_class` (`phone`, `tablet` or `desktop`, from the User-Agent) and `browser_language` (the first language of Accept-Language, lowercased, such as `fr-ca`). None of it comes from what the person typed: the page address and headers come with the request, and the referring site from the form's script (`document.referrer`). A value that does not fit is dropped by the server and refused by the table's checks. A duplicate keeps the first lead's. The privacy notice says what is kept (`privacy.collectBody`).
- `notified_at` records the Abar team's email about the lead (set once; only sent when a team address is set). `withdrawn_at` is set by an admin when someone withdraws consent, until the invitation email brings an unsubscribe link.
- `lead_submission_attempts` is the form's rate limit: one row per accepted attempt, keyed by an HMAC-SHA256 of the visitor's IP address (IPv6: the /64 prefix) made with a server-only secret. The address itself is never stored. Rows older than two days are deleted on each submission. As a short-lived counter it has a `bigint` identity id instead of a uuid.
- `submit_restaurant_lead()` runs as one transaction, one submission at a time: it deletes old attempts; refuses (`rate_limited`) when there were 500 attempts or 200 new leads in the last 24 hours; with an IP hash, refuses after 5 attempts in 10 minutes or 20 in 24 hours, and otherwise records the attempt; then stores the lead (`created` with its id) or, when the email is already known, changes nothing (`duplicate`, no id). A refused attempt is not recorded. Calls without an IP hash record no attempt and are bounded by the daily lead cap.
- `lead_keep_alive()` returns the number of leads created in the last 24 hours, and nothing else. A daily Vercel cron job calls it through PostgREST (`/api/cron/keep-alive`), so the free-plan hosted project sees a real query every day (docs/RUNBOOK.md, "Free plan: pausing, keep-alive and backups"). It only reads (`stable`).
- The three functions run with the caller's rights (security invoker) and only the service role may call them. The service role can insert the lead columns, read back only `id`, `created_at` and `notified_at`, and update only `notified_at`; on attempts it can read, insert and delete. It cannot read names, emails or phone numbers, change a lead or delete one. Reading, correcting and deleting leads is an admin task in the Supabase dashboard (see `docs/RUNBOOK.md`).

## Entity relationships

Every table except `tags`, `guests`, `push_tokens`, `chat_messages`, `consent_wordings` and `merge_tickets` also belongs to a restaurant; those links are left out to keep the diagram readable. `consents.wording_version` names a `consent_wordings` version but is not a foreign key, because consents recorded before that table existed name older versions. `merge_tickets` links only to Supabase Auth users, so it is not drawn. `restaurant_leads` and `lead_submission_attempts` stand alone (no foreign keys) and are not drawn.

```mermaid
erDiagram
  restaurants ||--o{ restaurant_members : "has"
  restaurants ||--o{ staff : "employs"
  restaurants ||--o{ devices : "signs in"
  restaurants ||--o{ dining_tables : "has"
  dining_tables ||--o{ qr_codes : "printed on"
  restaurants ||--o{ menus : "publishes"
  menus ||--o{ menu_sections : "contains"
  availability_windows |o--o{ menu_sections : "limits"
  menu_sections ||--o{ menu_items : "lists"
  menu_items ||--o{ item_variants : "comes in"
  menu_items ||--o{ item_modifier_groups : "offers"
  modifier_groups ||--o{ item_modifier_groups : "used by"
  modifier_groups ||--o{ modifier_options : "has"
  tags ||--o{ item_tags : "applied as"
  menu_items ||--o{ item_tags : "tagged"
  menu_imports |o--o{ menus : "source of"
  guests ||--o{ guest_restaurants : "visits"
  restaurants ||--o{ guest_restaurants : "knows"
  qr_codes |o--o{ guest_restaurants : "first scan"
  guests ||--o{ consents : "gives"
  consent_wordings |o--o{ consents : "worded as"
  restaurants ||--o{ offers : "runs"
  offers ||--o{ rewards : "issued as"
  guests ||--o{ rewards : "holds"
  staff |o--o{ rewards : "redeemed by"
  devices |o--o{ rewards : "redeemed on"
  rewards |o--o{ redemption_attempts : "tried"
  guests ||--o{ points_ledger : "earns"
  orders |o--o{ points_ledger : "earned by"
  guests ||--o{ referrals : "refers"
  guests |o--o{ orders : "places"
  dining_tables |o--o{ orders : "at"
  orders ||--o{ order_items : "contains"
  menu_items |o--o{ order_items : "snapshot of"
  orders ||--o{ order_events : "history"
  printers ||--o{ print_jobs : "prints"
  orders ||--o{ print_jobs : "printed as"
  automations |o--o{ messages : "sends"
  guests ||--o{ messages : "receives"
  guests ||--o{ ratings : "leaves"
  orders |o--o| ratings : "rated by"
  guests |o--o{ chat_sessions : "asks"
  chat_sessions ||--o{ chat_messages : "contains"
  restaurants ||--o{ audit_log : "records"
```

## Public functions

| Function                                 | Who          | Returns                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_restaurant_profile(slug)`           | anyone       | The safe profile of a live or paused restaurant: name, slug, status, cuisine, logo, theme, page colors, hours, time zone, city, ordering mode, order and review links, currency, the active welcome offer, whether guests may ask about its menu now (`menu_chat`), whether it says that its whole menu is halal (`whole_menu_halal`), and who certified it if it told (`halal_certified_by`). Empty when not visible. |
| `get_published_menu(slug)`               | anyone       | Every published menu with sections, availability windows, items, variants, modifier groups and options, and confirmed tags only, plus `allergens_unconfirmed` per item, and the restaurant's `whole_menu_halal` and `halal_certified_by`. `null` when not visible.                                                                                                                                                     |
| `submit_restaurant_lead(...)`            | service role | One row `(outcome, lead_id)`: `created` with the new lead's id, `duplicate` (email known, nothing changed, no id) or `rate_limited` (nothing stored, no id). Takes the lead fields, consent proof, accepted versions, an IP hash if any and where the lead came from (see Restaurant leads).                                                                                                                           |
| `mark_restaurant_lead_notified(lead_id)` | service role | Nothing. Sets `notified_at` the first time; later calls change nothing.                                                                                                                                                                                                                                                                                                                                                |
| `lead_keep_alive()`                      | service role | The number of leads created in the last 24 hours (`integer`). Read only; the daily keep-alive job calls it.                                                                                                                                                                                                                                                                                                            |

The app's scanner and Home (see Scanning and Home) read these. Server code has no use for them, so the service role cannot call them either. The web's menu page calls `record_restaurant_open` as the signed-in diner.

| Function                           | Who                               | Returns                                                                                                                                                                                                                                                                         |
| ---------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resolve_qr_code(code)`            | anyone                            | Zero or one row `(restaurant_slug, restaurant_name, table_id, table_label, kind)` for a code from a table, counter or flyer QR code, counting one scan. Empty for an unknown code, an inactive table and a restaurant diners cannot see. Call it with POST (it writes).         |
| `get_my_restaurants()`             | signed in, anonymous sessions too | One row per restaurant the caller's guest profile has visited, newest visit first: `slug, name, logo_path, theme, page_theme, status, visit_count, last_visit_at, points_balance`. Live and paused restaurants only. Empty without a guest profile (so for anonymous sessions). |
| `record_restaurant_open(slug)`     | signed in, anonymous sessions too | Nothing. The caller opened this live or paused restaurant: it becomes their most recent (see Recently opened restaurants). Unknown slugs and restaurants diners cannot see change nothing. Call it with POST (it writes).                                                       |
| `get_my_recent_restaurants(limit)` | signed in, anonymous sessions too | The restaurants the caller opened lately, newest first: `slug, name, logo_path, theme, page_theme, status, last_opened_at`. Live and paused only. `limit` 1 to 10, default 3.                                                                                                   |

The app asks for its newest build (see App releases). Server code reads the table itself, so the service role cannot call this.

| Function                                    | Who    | Returns                                                                                                                                                                                    |
| ------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `get_latest_app_release(variant, platform)` | anyone | Zero or one row `(version, build_number, install_url, min_supported_build, released_at)`: the highest build recorded for that variant and platform, and the oldest build that still works. |

The app's sign-in functions (next section) act for the signed-in caller. The service role cannot call them, because there is no caller to act for.

| Function                                                                                                                                          | Who                                                                                            | Returns                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `register_push_token(token, platform, app_version)`                                                                                               | signed in, anonymous sessions too                                                              | Nothing. Saves or moves the phone's Expo push token to the caller and enables it again. `app_version` is optional.                                                                                                      |
| `unregister_push_token(token)`                                                                                                                    | anyone who knows the token                                                                     | Nothing. Disables the token.                                                                                                                                                                                            |
| `ensure_guest(first_name)`                                                                                                                        | signed in with a confirmed phone                                                               | The caller's guest id, creating the guest if there is none.                                                                                                                                                             |
| `update_consent(restaurant_id, channel, granted, wording_version, source)`                                                                        | a guest                                                                                        | The new `consents` row id.                                                                                                                                                                                              |
| `create_merge_ticket()`                                                                                                                           | an anonymous session, or an account that signed in only with Google (`private.is_google_only`) | A single-use token (64 lowercase hex characters) that expires in 10 minutes.                                                                                                                                            |
| `create_restaurant(p_request_id, p_name, p_timezone)`                                                                                             | signed in with a real account                                                                  | `{ ok: true, restaurant }`, a draft with the caller as its owner, or `{ ok: false, error: 'too_many_drafts' }`. See "Creating a restaurant".                                                                            |
| `get_managed_menus(p_restaurant_id)`                                                                                                              | a member                                                                                       | The restaurant's menus: each live one with its draft, and drafts never published, with how many dishes they have and how many need a look.                                                                              |
| `get_draft_menu(p_menu_id)`, `get_menu_preview(p_menu_id)`                                                                                        | a member                                                                                       | A draft as its owner edits it (`DraftMenu`), and any menu as guests would see it (`PublishedMenu`). Null when it is not the caller's.                                                                                   |
| `create_menu(...)`, `edit_menu(p_menu_id)`                                                                                                        | a member                                                                                       | `{ ok: true, menu_id }`, a new draft or the draft of a live menu, or why not. See "Editing and publishing a menu".                                                                                                      |
| `save_menu_section`, `save_menu_item`, `save_menu_choice`, `delete_menu_choice`, `sort_menu`, `mark_dishes_reviewed`                              | a member                                                                                       | `{ ok: true }`, or `{ ok: false, error }` with `no_draft`, `not_found` or `too_many`. They change a draft only.                                                                                                         |
| `publish_menu(p_menu_id, p_allergens_checked)`                                                                                                    | a member                                                                                       | `{ ok: true, menu_id, version }`, or `{ ok: false, error }`, with the dishes to put right in `item_ids`.                                                                                                                |
| `start_menu_import(p_restaurant_id, p_import_id, p_files)`, `retry_menu_import(p_import_id)`                                                      | a member                                                                                       | `{ ok: true }`, with where each file goes for a new one, or `{ ok: false, error }`: `daily_limit`, `busy`, `too_many` or `not_found`. See "Importing a menu".                                                           |
| `get_menu_import(p_import_id)`                                                                                                                    | a member                                                                                       | How an import is doing (`MenuImportProgress`): its sections so far, its drafts, or what went wrong. Null when it is not the caller's.                                                                                   |
| `set_dish_availability(p_item_id, p_state)`                                                                                                       | a member                                                                                       | `{ ok: true, is_available, sold_out_until }`. Changes the live menu at once.                                                                                                                                            |
| `take_down_menu(p_menu_id)`                                                                                                                       | a member                                                                                       | `{ ok: true, menu_id }`, the draft it leaves, or `{ ok: false, error: 'not_found' }`.                                                                                                                                   |
| `get_opening(p_restaurant_id)`                                                                                                                    | a member                                                                                       | What it needs before it opens, its welcome gift, its tables with their codes and scans, and the code for the whole restaurant (`RestaurantOpening`).                                                                    |
| `get_restaurant_numbers(p_restaurant_id, p_days)`                                                                                                 | a member                                                                                       | How the restaurant did in the last 7, 30 or 90 days (`now`) and in as many days before (`before`), and what there is to do next. Other days are refused (`22023`).                                                      |
| `add_tables(p_restaurant_id, p_labels)`, `rename_table(p_table_id, p_label)`, `remove_table(p_table_id)`, `add_counter_code(p_restaurant_id)`     | a member                                                                                       | `{ ok: true, opening }`, or `{ ok: false, error }`: `not_found`, `name_taken` or `too_many`.                                                                                                                            |
| `save_welcome_gift(p_restaurant_id, p_gift)`                                                                                                      | a member                                                                                       | `{ ok: true, opening }`.                                                                                                                                                                                                |
| `open_restaurant(p_restaurant_id)`                                                                                                                | the owner                                                                                      | `{ ok: true, opening }`, also when it is open already, or `{ ok: false, error }`: `owner_only`, or `not_ready` with `needs`.                                                                                            |
| `get_restaurant_settings(p_restaurant_id)`                                                                                                        | a member                                                                                       | How guests order, the Orders screens that are signed in, and how many guests and unused rewards the restaurant has (`SettingsPage`).                                                                                    |
| `save_ordering(p_restaurant_id, p_takes_orders, p_order_url)`, `set_restaurant_paused(p_restaurant_id, p_paused)`, `sign_out_screen(p_device_id)` | a member                                                                                       | `{ ok: true, settings }`, or `{ ok: false, error }`: `needs_link`, `not_open` or `not_found`.                                                                                                                           |
| `delete_restaurant(p_restaurant_id, p_name)`                                                                                                      | the owner                                                                                      | `{ ok: true }`, or `{ ok: false, error }`: `owner_only`, `wrong_name` or `orders_open`.                                                                                                                                 |
| `redeem_merge_ticket(token)`                                                                                                                      | signed in with a phone (not anonymous)                                                         | `{ orders_moved, orders_skipped, push_tokens_moved, chat_sessions_moved, google_linked }`: four integers, and whether the ticket's Google sign-in moved to the caller. Recently opened restaurants move too, uncounted. |

The Orders screen's functions (see The Orders screen) act for the caller too: an owner or manager setting up a screen, or the screen's own session.

| Function                                            | Who                                       | Returns                                                                                                                                                                |
| --------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_managed_restaurants()`                         | signed in                                 | The restaurants the caller owns or manages, by name: `id, slug, name, status, logo_path, role`. Empty for everyone else.                                               |
| `start_device_pairing(restaurant_id, label)`        | the restaurant's owner or a manager       | A one-time pairing code (64 lowercase hex characters) for ten minutes.                                                                                                 |
| `complete_device_pairing(code)`                     | an anonymous session that is not a screen | `{ ok: true, device: { id, label, restaurant_id } }`, or `{ ok: false, error }`: `expired`, `not_anonymous` or `already_paired`.                                       |
| `get_orders_board()`                                | an Orders screen                          | The restaurant, the device, `active`, `done`, `done_count`, `groups` and `server_time`; null for anyone else.                                                          |
| `set_group_member_paid(group_id, member_id, cents)` | an Orders screen, or a member             | `{ ok: true, group }`, or `{ ok: false, error, group? }`: `not_found`, `member_not_found`, or `changed` with the group as it is now. Null `cents` takes the tick back. |
| `close_group_from_screen(group_id)`                 | an Orders screen, or a member             | `{ ok: true }`, or `{ ok: false, error: 'not_found' }`.                                                                                                                |
| `set_order_status(order_id, from, to, reason)`      | an Orders screen, or a member             | `{ ok: true, order }`, or `{ ok: false, error, order? }`: `not_found`, `changed`, `not_allowed` or `reason_required`.                                                  |
| `leave_orders_screen()`                             | an Orders screen                          | Whether a screen was signed out (`false` when the caller is not one).                                                                                                  |

Redeeming and giving points at the counter, and the Staff page (see Staff and redeeming). The first eight act for the calling Orders screen, the rest for the calling owner or manager.

| Function                                                            | Who                                 | Returns                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_redeem_screen()`                                               | an Orders screen                    | The restaurant, the device, who it is unlocked for, whether anyone has a PIN (`staff_ready`), `locked_until`, what a point costs there (`cents_per_point`, null when it gives none), what happened today while unlocked and `server_time`; null for anyone else. |
| `unlock_redeem(pin)`                                                | an Orders screen                    | `{ ok: true, staff, today }`, or `{ ok: false, error }`: `signed_out`, `no_staff`, `invalid_pin` (with `tries_left`) or `rate_limited` (with `retry_at`).                                                                                                        |
| `lock_redeem()`                                                     | an Orders screen                    | Whether it was unlocked.                                                                                                                                                                                                                                         |
| `check_reward(code)`                                                | an unlocked Orders screen           | `{ ok: true, reward }` when the code can be redeemed now, else `{ ok: false, error }`: `signed_out`, `locked`, `rate_limited`, `not_found`, or `expired`, `already_redeemed`, `void` or `not_valid_now` with the reward. Uses nothing up.                        |
| `redeem_reward(code, min_spend_confirmed)`                          | an unlocked Orders screen           | As `check_reward`, after redeeming the code, plus `confirm_min_spend` when the reward has a minimum spend nobody confirmed.                                                                                                                                      |
| `find_guest(code)`                                                  | an unlocked Orders screen           | Whose account code this is: `{ ok: true, guest, order_cents, recent_bill }`, or `{ ok: false, error }`: `signed_out`, `locked`, `rate_limited` or `not_found`. Changes nothing for the guest.                                                                    |
| `add_bill(code, amount_cents, request_id, again)`                   | an unlocked Orders screen           | `{ ok: true, bill }` after giving the points, once per `request_id`; else an error as above, or `invalid_amount`, `no_points`, or `confirm_again` with `recent_bill`.                                                                                            |
| `undo_bill(bill_id)`                                                | an unlocked Orders screen           | `{ ok: true, bill }` after taking the points back, or `{ ok: false, error }`: `signed_out`, `locked`, `not_found`, `too_late` or `spent`.                                                                                                                        |
| `get_staff(restaurant_id)`                                          | the restaurant's owner or a manager | `{ timezone, staff, activity, server_time }`: everyone who works or worked there (never a PIN, only whether there is one) and the last 50 redemptions, refusals and bills of 30 days. 42501 for anyone else.                                                     |
| `add_staff(restaurant_id, name, pin)`                               | the restaurant's owner or a manager | `{ ok: true, staff }`, or `{ ok: false, error }`: `invalid_name`, `too_many`, `invalid_pin`, `easy_pin` or `pin_taken`. 42501 for anyone else.                                                                                                                   |
| `set_staff_pin(staff_id, pin)`                                      | the restaurant's owner or a manager | The same, plus `not_found`. Also brings back someone who was removed.                                                                                                                                                                                            |
| `remove_staff(staff_id)`                                            | the restaurant's owner or a manager | `{ ok: true, staff }` or `{ ok: false, error: 'not_found' }`.                                                                                                                                                                                                    |
| `get_points_rewards(restaurant_id)`                                 | the restaurant's owner or a manager | `{ currency, timezone, cents_per_point, rewards }`: every reward for points, on offer or not, with how often guests got it and used it (see Rewards for points). 42501 for anyone else.                                                                          |
| `save_points_reward(restaurant_id, reward_id, title, details, ...)` | the restaurant's owner or a manager | Adds a reward for points (`reward_id` null) or changes one: `{ ok: true, reward }`, or `{ ok: false, error }`: `not_found`, `too_many` or `invalid_` with the field. 42501 for anyone else.                                                                      |
| `set_points_reward_active(reward_id, active)`                       | the restaurant's owner or a manager | `{ ok: true, reward }`, or `{ ok: false, error }`: `not_found` or `too_many`.                                                                                                                                                                                    |

Signing up and what an order gives (see Sign-up, and What a first order gives) also act for the caller, a real account with a confirmed phone, except where the table says so.

| Function                                                                                                    | Who                                   | Returns                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `complete_sign_up(first_name, email, terms_version, privacy_version, source, birthday_month, birthday_day)` | signed in with a confirmed phone      | The caller's guest id. Sets the name, and the email and birthday when given, and records the accepted terms and privacy notice.                                                                                                                                            |
| `save_my_email(email)`                                                                                      | signed in with a finished sign-up     | Nothing. Adds a typed email, unconfirmed; an account with a confirmed one keeps that. 22023 when it is not an email address.                                                                                                                                               |
| `get_my_order_perks(order_id)`                                                                              | anyone with a session, also anonymous | What one of the caller's own orders gives them (`OrderPerks`): `{ needs, gift, points }`, or null. See What a first order gives.                                                                                                                                           |
| `claim_order_perks(order_id, source, promo_wording_versions, qr_code)`                                      | signed in                             | `{ ok: true, perks }`, or `{ ok: false, error }`: `sign_up_needed` or `unavailable`. Makes an order placed before signing up the caller's.                                                                                                                                 |
| `get_my_account_code()`                                                                                     | signed in                             | The caller's account code (see Points for a bill), made the first time they ask. Null without a guest profile.                                                                                                                                                             |
| `get_my_rewards()`                                                                                          | signed in                             | The caller's rewards with their title and description, what they cost in points (`points_spent`, null for a gift), from when they can be used (`starts_at`, null for at once) and the restaurant's slug, name, logo, colors, `currency` and `timezone`, active ones first. |
| `get_my_points(slug)`                                                                                       | signed in                             | The caller's points at each restaurant they joined, or at the one named, with the rewards they can get there (see Rewards for points).                                                                                                                                     |
| `claim_points_reward(offer_id, points_price, request_id)`                                                   | signed in with a finished sign-up     | `{ ok: true, reward, points_balance }`, once per `request_id`, or `{ ok: false, error }`: `sign_up_needed`, `unavailable`, `price_changed` (with the price) or `not_enough_points` (with the balance and the price).                                                       |

## Sign-in, consent and push (app M2)

The diner app signs in with a phone number and an SMS code (Supabase Auth's phone provider). Before that, it can browse as an anonymous session. Migration `20261213040000_app_sign_in_support` adds what the app needs from the database.

### Guest profile

After the code is confirmed, the app asks for a first name and calls `ensure_guest(first_name)`. It needs a non-anonymous account whose `auth.users` row has a phone and `phone_confirmed_at`. Supabase stores the number without its plus, so the guest gets `'+' || phone`, checked with `private.is_e164`. The first name is trimmed and must be 1 to 60 characters without line breaks. If the account already has a guest, `ensure_guest` returns its id and changes nothing, so the name is only used the first time. Two calls at the same moment create one guest (`guests.user_id` is unique).

### Consent wordings and consent changes

- `consent_wordings` holds every consent statement ever shown, by `version` (1 to 40 characters, the same rule as `consents.wording_version`), with its channel, locale and exact text. `body_sha256` is the lowercase hex SHA-256 of the UTF-8 text, and a check constraint recomputes it, so a row can never carry a wrong hash. Rows never change or go away (the append-only trigger). The first row is `push-2026-12`, word for word `en.consent.push` in `@tekmadev/abar-shared`, with the hash in `CONSENT_WORDINGS.push.sha256`. To change a statement, add a new version in the shared package and seed it in a new migration; `schema-sync.test.ts` fails until the two agree.
- Clients cannot read the table. They already carry the statements in the shared package and send only the version, so there is nothing for them to read, and the Data API exposes one table fewer. The service role can read it; nobody but a migration can add to it.
- `update_consent(restaurant_id, channel, granted, wording_version, source)` appends a `consents` row for the caller's guest and returns its id. The caller must be signed in, not anonymous (both checks above), and have a guest profile. The wording must exist and be for the same channel, and the row records its version and the hash the database stores; a client never sends a hash. A null `restaurant_id` means Abar-wide; otherwise the guest must already have a `guest_restaurants` row for that restaurant (an unknown restaurant gets the same answer). Clients may use the sources `web_settings`, `app_settings` and `app_push_primer`; claims, STOP and START replies and admin changes are recorded by their own server code. A restaurant's wording (its text names `{restaurant}`) needs a restaurant (migration `20261216200000_account_settings`).
- `app_push_primer` is a new `consent_source` value: consent given on the app's screen that explains notifications before the phone asks for permission.

### Push tokens

- `register_push_token(token, platform, app_version)` is for any signed-in account, anonymous sessions included. It upserts on the token: the row moves to the caller (a token belongs to one phone, and another account may sign in on it), with the new platform and app version, `disabled_at` cleared and `last_seen_at` set. The token must match the table's format (`ExponentPushToken[...]`) and be at most 200 characters; the app version is trimmed and at most 40 characters. An account keeps its ten most recently used phones; the rest are deleted when one registers (migration `20261231100000_push_token_limit`).
- On Android the app creates three notification channels: `orders` (high importance), `rewards` (default) and `offers` (low). Their names and descriptions are `app.notificationChannels.*` in the shared copy. From app version 0.6.0 there is a fourth, `order-ready`, which rings like a restaurant pager (see Order alerts). The ids are `PUSH_CHANNELS` in `@tekmadev/abar-shared/push`. Android does not show a notification sent to a channel the phone does not have, so the server picks one by the token's `app_version`.
- `unregister_push_token(token)` sets `disabled_at` instead of deleting, so registering again brings the token back. It works signed in or not, because the app may call it after its session has ended; knowing the token is the proof. An unknown token is a quiet no-op. A malformed or missing token is an error (22023), so a bug in the app shows up instead of silently doing nothing.

### Merging an anonymous session into an existing account

An anonymous session can link a phone number to itself, unless the number already belongs to another account. Then the app cannot link it, so it moves the anonymous session's things over instead:

1. Still signed in as the anonymous session, the app calls `create_merge_ticket()`. It works only when the JWT and `auth.users` both say anonymous. The database returns a random token (`extensions.gen_random_bytes(32)` as 64 lowercase hex characters), stores only its SHA-256 in `merge_tickets`, and lets it live 10 minutes. An account can hold at most 5 open (unexpired, unused) tickets; an advisory lock keeps that true under concurrent calls.
2. The app signs in to the existing account with the SMS code and calls `redeem_merge_ticket(token)`. The caller must not be anonymous. The ticket must exist, be unused and unexpired, come from another account, and that account must still be anonymous.
3. The ticket row is locked, so two redeems at once cannot both succeed. The anonymous account's orders, push tokens, AI chat sessions and recently opened restaurants move to the caller (`user_id`; for a restaurant both opened, the later time stays, and the caller keeps its newest 10). An order keeps its idempotency key, which is unique per account, so an order whose key the caller already used stays behind and is counted in `orders_skipped`. Where a moved order or chat session has no `guest_id`, it gets the caller's guest only if that guest already has a relationship with the restaurant, so a merge never links a guest to a restaurant they have not claimed at. The ticket is marked used (`redeemed_at`, `redeemed_by`).
4. The anonymous account stays in `auth.users`. A cleanup job can delete it later (its orders then keep a null `user_id`, and its tickets go with it).

`merge_tickets` has row level security on, no policies and no client grants. Only these two functions touch it; the service role keeps its default access for that cleanup job.

### Linking Google to a phone account

A diner who signed up with their number and later taps "Continue with Google" gets a second account from Supabase Auth, with Google alone. Supabase links a Google sign-in to an existing account only by a confirmed sign-in email, and a phone account has none (the email typed at sign-up lives in `guests`). So when the diner then gives their number, it is taken. The same merge tickets join the two (migration `20261215233000_link_google_on_merge`, Shajeed 2026-12-15):

1. Still signed in with Google, the web or the app calls `create_merge_ticket()`. Besides an anonymous session, it accepts an account for which `private.is_google_only(user)` holds: not anonymous, no confirmed phone, at least one Google identity and no other, no `guests` row and no `restaurant_members` row. An account with anything a merge cannot move (a guest profile, a restaurant role) is refused as before.
2. The diner signs in to the phone account with the texted code, which calls `redeem_merge_ticket(token)`. The ticket's account must still be anonymous or Google-only. Orders, push tokens, chat sessions and recently opened restaurants move as above.
3. For a Google-only ticket and a caller with a confirmed phone, the function also links Google, when it can give the caller a confirmed sign-in email: the caller's own, if confirmed; or, when the caller has none, the Google identity's email when Google verified it (`identity_data.email_verified`) and no other account uses it. It then moves the Google identities to the caller (`auth.identities.user_id`), deletes the Google-only account (its sessions and its merge tickets, this one included, go with it), sets the caller's email and `email_confirmed_at` if it had none, adds `email_verified` to its user metadata, and rebuilds `raw_app_meta_data.providers` (in the order the identities were made; `provider` is the first). It answers `google_linked: true`. The next "Continue with Google" opens the phone account.
4. Otherwise (no confirmed phone, an unconfirmed email of the caller's own, Google's email unverified or used by another account) nothing about sign-in changes: `google_linked` is false and the Google-only account stays, with nothing left in it.

Why the email: Supabase Auth's own `linkIdentity` sets and confirms the email the same way. A Google sign-in to an account with no confirmed email counts it as unconfirmed and removes its other identities, the phone included (`RemoveUnconfirmedIdentities` in supabase/auth). So linking without a confirmed email would break signing in with the number.

The app can also link Google from Profile with Supabase's own manual linking (`linkIdentity`), which needs "Allow manual linking" on in the Auth settings (RUNBOOK, "Diner sign-up on the web").

### Errors

Every function raises a specific message with one of three codes. PostgREST answers 401 or 403 for 42501, and 400 for the others.

| Code    | Meaning                       | Messages                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `42501` | Who is calling is not allowed | `Not signed in`, `Not available to an anonymous session`, `Only an anonymous session can do this`, `Phone number not confirmed`, `No guest profile for this account`, `No relationship with this restaurant`                                                                                                                                                                                                                                                                                                             |
| `22023` | A parameter is wrong          | `Malformed Expo push token`, `Platform is required`, `App version is longer than 40 characters`, `The account phone number is not a valid E.164 number`, `First name must be 1 to 60 characters`, `Channel and granted are required`, `Consent source <source> is not allowed here`, `Unknown consent wording version: <version>`, `Consent wording <version> is for <channel>, not <channel>`, `Consent wording <version> is a restaurant's and needs its restaurant`, `Malformed merge ticket`, `Unknown merge ticket` |
| `23514` | A rule says no                | `Too many open merge tickets`, `This merge ticket was already used`, `This merge ticket has expired`, `A merge ticket cannot be redeemed by the account that made it`, `The account that made this merge ticket is no longer anonymous` (hint: nor one that signed in only with Google)                                                                                                                                                                                                                                  |

### Hosted projects: `rls_auto_enable()`

A Supabase dashboard setting creates `public.rls_auto_enable()`, an event-trigger function that `anon` can execute, which the security advisor flags. The same migration revokes execute on it from `public`, `anon` and `authenticated` where it exists. It never exists locally or in CI, so there it does nothing. If the migration role cannot revoke (it does not own the function), the deploy goes on with a warning, and the revoke has to be run by the function's owner.

## Scanning and Home (app M3)

Migration `20261214030000_app_scan_and_home` adds what the app's Scan tab, "Enter restaurant code" and Home need. The shared package has the matching rules (`normalizeQrCode`, `parseAbarLink`, `restaurantMediaUrl`) and row schemas (`ResolvedQrCode`, `MyRestaurant`).

### QR codes

- A table's QR code holds `https://abar.food/q/<code>`, and the same 8 characters are printed under it (`formatQrCode`: `K7M3-QP2A`) for diners who type them. Counter and flyer codes work the same way, without a table.
- `resolve_qr_code(code)` reads codes as `private.normalize_qr_code` does (upper case, no spaces or dashes, 6 to 12 characters of the code alphabet) and answers only what the restaurant's public profile shows anyway. It counts a scan only for a code it finds, so typos and guesses count nothing.
- Anyone can call it, so anyone can raise a code's `scan_count` by calling it again and again. Scan counts are a rough measure for owners, not a basis for rewards; a rate limit comes with the `/q/<code>` page in W4 if counts need to be trusted (docs/OPEN_QUESTIONS.md).
- `qr_codes.updated_at` changes when a code is edited (`code`, `restaurant_id`, `table_id`, `kind`), not when it is scanned.

### Home

`get_my_restaurants()` lists the restaurants of the caller's guest profile. Anonymous sessions have no guest profile until they sign in with a phone number, so their Home shows the empty state. Progress to the next reward is not returned yet: it comes with each restaurant's list of rewards bought with points (Q5).

### Recently opened restaurants

The Scan tab lists the last few restaurants the account opened, so going back to one is a tap (Shajeed, 2026-12-16; migration `20261216210000_recent_restaurants`, shared `MyRecentRestaurant` and `MAX_RECENT_RESTAURANTS`).

- `recent_restaurants` has one row per account and restaurant, keyed by `(user_id, restaurant_id)`, with `last_opened_at`. Any account has them, anonymous sessions too, so a scan before signing up counts; `redeem_merge_ticket` moves them with the rest.
- `record_restaurant_open(slug)` saves the open: the app calls it when a restaurant's page opens (a scan, a typed code, a link), and the web's menu page calls it after the page is sent when the browser is signed in, so a scan with the phone's camera counts too. Only live and paused restaurants are saved, and each account keeps its newest 10 (`private.trim_recent_restaurants`).
- Opening is not joining: no guest profile, `guest_restaurants` row, visit or consent comes from it, and the restaurant never sees who opened it. Diners read and remove their own rows; nobody else reads them.
- `get_my_recent_restaurants(limit)` returns them newest first, in the shape of `get_my_restaurants` without visits or points. A restaurant that goes back to draft or is archived drops out of the list, though its row stays until newer opens push it out.

### Logos and menu photos

The `restaurant-media` storage bucket is public and takes WebP files of at most 2 MiB. `restaurants.logo_path` and `menu_items.photo_path` name a folder in it (for example `<restaurant id>/items/<photo id>`) holding one file per size, `card.webp` (480 by 360), `sheet.webp` (1200 by 900) and `logo.webp` (256 square), at `https://<project ref>.supabase.co/storage/v1/object/public/restaurant-media/<path>/<size>.webp`. Supabase's free plan cannot resize images on request, so the sizes are made at upload, and a new photo gets a new folder so URLs can be cached for good. There are no policies on `storage.objects`, so only the service role writes.

An owner's logo (W2, `apps/web/lib/dashboard/logo.ts`) goes through the server: it checks that the caller runs the restaurant, makes the picture into a fresh `logo.webp` (which drops everything else the file held, such as where a photo was taken), stores it with the secret key in `<restaurant id>/logo/<new id>`, and then saves `logo_path` with the owner's own token. Whichever of the old and new logo is not used is deleted.

A dish's photo (W3, `apps/web/lib/dashboard/photo.ts`) goes the same way, into `<restaurant id>/items/<new id>` in both sizes, once its owner has placed it in a 4 by 3 frame in the browser. It is stored right away, and goes on the dish of the draft when the dish is saved: `photo_path` is written with the owner's own token, only with a path in a folder of the dish's own restaurant. Guests get it when the menu is published. A live dish and its copy in a draft share one photo, so a photo is deleted only after a change left it on no dish of any menu (`photo-tidy.ts`: saving a dish, deleting a dish or a section, throwing a draft away, publishing).

## App releases (app updates)

Migration `20261214160000_app_releases` lets the diner app tell a diner about new builds. Most changes reach phones as over-the-air updates, which need no record here. A new build is needed when native code changes, and only this record can point an installed app at it.

- `app_releases` holds one row per build: its `variant` (`development`, `preview` or `production`), `platform` (`android` or `ios`), `version` (three numbers, such as `1.2.0`), `build_number` (the Android versionCode or iOS buildNumber, from 1 up, recorded once per variant and platform), `install_url` (https only: a store page, or the download page of a test build) and `min_supported_build`, the oldest build that still works (null: every build does; never above the row's own build).
- `get_latest_app_release(variant, platform)` returns zero or one row, the highest build number: `version, build_number, install_url, min_supported_build, released_at`. Anyone may call it; the shared `AppRelease` schema reads it and `appUpdateStatus(runningBuild, release)` says `required`, `available` or `current`.
- The table has row level security on, no policies and no client grants. The service role may add rows and read them; nothing may change or delete a row, so a wrong row is fixed by recording a newer build. Rows are added after each build is uploaded (docs/OPEN_QUESTIONS.md, Q49).

## Restaurant page colors

Migration `20261215030000_restaurant_page_theme` lets a restaurant's whole page take its colors (Shajeed, 2026-12-14; design brief 5.3).

- `restaurants.page_theme` is null or a JSON object `{ scheme, bg, surface, sunken, ink, muted, line, primarySoft }` (`scheme` is `light` or `dark`, the rest `#RRGGBB`). It is a column of its own, not part of `theme`, because older app builds read `theme` with a strict schema and would refuse the whole profile.
- `get_restaurant_profile` and `get_my_restaurants` return it right after `theme`. The shared `PageTheme` schema reads it, and a value it cannot read becomes null, which is Abar's light page.
- The database only checks that it is an object. The contrast checks (`pageColorIssues`, and the theme's primary on the page in `RestaurantAppearance`) run in shared code, so no client may write the column: owners and staff have no update grant on it, and server code writes it after the checks (docs/OPEN_QUESTIONS.md, Q51).

## Sign-up

Migration `20261215100000_welcome_claim` lets a diner sign up, on the web (W4) and in the app: the phone is confirmed with a texted code, the terms box is required, a birthday and the offers box are optional. Since migration `20270104090000_email_optional` an account can do without an email; a welcome gift cannot (see What a first order gives).

- `legal_versions` lists every published version of the terms of use and the privacy notice with the SHA-256 of its text, the same values as the shared `LEGAL_TEXT_SHA256`. Append-only; no client access. A new version of either page adds a row in a new migration.
- `legal_acceptances` records each time a diner accepted the terms and the privacy notice: the guest, both versions (each must be a published version of the right page) and where (`web_sign_up` or `app_sign_up`). Append-only; a diner reads their own rows. Restaurant leads keep their accepted versions on `restaurant_leads` instead.
- A diner is signed up when they have at least one acceptance (`private.is_signed_up`). `complete_sign_up` makes it so: it creates the guest profile from the confirmed phone if needed, sets the first name (1 to 60 characters, no control characters), the email when one is given (trimmed, lowercased, at most 254 characters, with an `@` and a dot after it; null or blank keeps the one there is), sets the birthday when both month and day are given (the day must exist in that month; February 29 is allowed; the year is cleared), and records an acceptance. Calling it again updates the details and records another acceptance. A typed email is stored unconfirmed, and never replaces a confirmed one (see The account email).
- `save_my_email` adds an email later, by the same rules, for a diner who has signed up. The page of an order asks for it when that is all a gift is waiting for.
- `get_my_rewards` returns the caller's rewards at live and paused restaurants for the reward page and the app's Rewards tab. It reads the stored status; a reward past `expires_at` is expired whatever it says (shared `effectiveRewardStatus`), and one with a `starts_at` still to come cannot be used yet (`startsLater`). Each row carries the restaurant's `currency` and `timezone` (migration `20261216152500_my_rewards_currency`), so the app can show a minimum spend and dates offline.
- Limits on asking for codes are Supabase Auth's (`auth.rate_limit` in `supabase/config.jsonc` and the dashboard). The web asks from its server, so Supabase sees the server's address; docs/OPEN_QUESTIONS.md has the choice of passing the diner's address on.

## What a first order gives

A guest's first order at a restaurant brings its welcome gift, for the next visit (Shajeed, 2026-12-22; OPEN_QUESTIONS 131), and every order brings points (OPEN_QUESTIONS 5). An order placed without an account offers both on its page. Migrations `20270105090000_order_points_after` and `20270106090000_first_order_gift`; until then a guest claimed the gift before ordering.

**The gift**

- **What earns it** (`private.gift_earners`): an order the kitchen accepted, a round of a group in which the guest had something, or a bill staff typed for them (`add_bill`) that was not taken back. So a restaurant that takes no orders through Abar can give a gift too.
- **Who gets it** (`private.can_get_gift`): a guest who has signed up and has an email. For one without an email it waits, and comes the moment there is one.
- **One per phone number per restaurant**, whichever account has it (`private.welcome_reward_of`). `private.give_welcome_gift` is the only place that gives one, and it is safe to call at any time: it takes a lock on the number and the restaurant, then does nothing when the gift is there or not due. Triggers call it for whatever may make a gift due: an order accepted, an order that becomes a guest's, a bill, an email, an accepted sign-up.
- **From when it can be used**: `rewards.starts_at`, the moment `private.is_new_visit` counts the next visit (`private.next_visit_at`: 4 hours after the order, and not before the next day where the restaurant is). `expires_at` counts the offer's days from then. `check_reward` and `redeem_reward` answer `not_valid_now` before it.
- **Where it came from**: `rewards.order_id` or `rewards.bill_id`. When that order is cancelled after all, or that bill taken back, an unused gift becomes `void`, and another order or bill of the guest's there gives it instead.
- The reward's code, its rules (`rules_snapshot`, the shared `RewardRules`) and the welcome message (`messages`, template `welcome`, when that automation is on) are as before.

**The points of an order placed without an account**

- An order becomes a guest's when they claim it, within 12 hours (`private.order_claim_time`, shared `ORDER_CLAIM_HOURS`), or when their anonymous session merges into their account (`redeem_merge_ticket`). Both set `orders.guest_id`, and the trigger `orders_got_guest` does the rest. An order that is not served yet gives its points when it is, as any other.
- **No meal counts twice**, whichever comes first. A bill typed after that takes the order off, as for every order of the guest's (`private.bill_orders`). A bill typed on the same visit before that gave points for the order already: `private.billed_before` keeps how much of it, and the order gives points only for the rest. Taking such a bill back gives the order what it was missing.

**What the page asks**

- `get_my_order_perks(order_id)` answers for the session that placed the order, signed in or not, and for everybody who had something in a group's round: `gift` (`offered`, `coming` until the kitchen accepts, `given` with the reward's id) and `points` (`offered`, `coming` until it is served, `given`, or `billed`), each null when there is nothing to say, and `needs`: `sign_up`, `email`, `claim` (nothing but the call below), or null.
- `claim_order_perks` makes the order the caller's and answers with the same. Sent again, it gives nothing more. It records the visit's QR code, and one `consents` row per wording of a ticked offers box, with the source `web_claim` or `app_claim`. On the website they are `promo-sms-2026-12` and `promo-email-2026-12`, the same statement for both; the app's box covers notifications as well (`promo-app-push-2026-12`, `promo-app-sms-2026-12`, `promo-app-email-2026-12`). A wording for notifications is taken from the app alone, and only one that names `{restaurant}`.
- **At the same moment.** Whoever may give a gift, points or a bill takes the same locks in the same order: the guest's bills at the restaurant, then the orders, then the number's gift. `bills_hold_orders`, and the lock at the start of `private.order_earns_gift`, are there for that alone. `pnpm test:race` plays orders accepted, claimed and billed at once, and a guest who signs in while staff type their bill.

## Creating a restaurant (W2)

`create_restaurant(p_request_id, p_name, p_timezone)` (migration `20261225090000_create_restaurant`) is the only way a restaurant comes to be: clients have no insert grant on `restaurants`. The caller, who needs a real account, becomes its owner, and it starts as a **draft**, which only its members see.

- **The address** (`slug`) is made from the name by `private.slug_from_name`: accents and apostrophes go, `&` becomes `and`, and every other gap is one hyphen. One that is taken gets a number (`-2` to `-9`), then six random characters. A name with no Latin letters or digits becomes `restaurant`.
- **Retries:** the form makes `p_request_id` once. The same id from the same account answers with the same restaurant (`restaurants.create_request_id`), so a lost answer never makes a second one. Calls of one account wait for each other.
- **Limit:** three restaurants that are not live yet for each owner (shared `MAX_DRAFT_RESTAURANTS`).
- **The rest** (address, hours, logo, theme, menu, first offer) is filled in after, with the column grants members have. The setup pages (`/dashboard/setup`) do that with the owner's token, so RLS decides whose restaurant it is. The theme is worked out on the server from the one color the owner chose, never taken from the browser, so its text always passes the contrast checks; `page_theme` stays as it is (Q51). Nothing here makes a restaurant live: `status` has no client grant (see Opening a restaurant).

## Editing and publishing a menu (W3)

Guests read the live menu; an owner or manager edits a **draft** of it, and publishing writes the draft into the live menu in one transaction (migration `20261226090000_menu_drafts`). Everything goes through functions that check the caller runs the restaurant; a menu that is not theirs answers as one that does not exist.

- **Opening a draft.** `create_menu` starts an empty one. `edit_menu` copies a live menu into a draft, or answers with the one there is: a live menu has at most one (`menus.draft_of`). Each copied row remembers the live row it came from (`origin_id`). A draft can be thrown away by deleting it, which changes nothing for guests.
- **Choices** ("Choose a sauce", `modifier_groups`) can be on many dishes, so a draft has its own copies of them too (`modifier_groups.draft_menu_id`). Clients no longer write choices, their options or their links directly, because that changed the live menu at once.
- **Saving.** One dish, section or choice at a time, with everything it has: what is missing from a list goes. The page makes the ids and keeps them for retries, so a lost answer never adds something twice. Two people on the same draft take turns, and the last one to save a dish wins (Q108).
- **Tags.** A tag the owner adds or changes is theirs and confirmed. One the AI suggested stays unconfirmed until the owner agrees, dish by dish or with the tick when publishing.
- **Publishing** takes `p_allergens_checked`, the owner's tick that the allergen and diet tags are right: it confirms every tag still waiting, in their name, now. It refuses, in this order: `no_draft`, `empty`, `no_price` and `needs_review` (with the dishes), `allergens_not_checked`, `name_taken`. The first publish turns the draft itself into the live menu. Later ones update the live rows in place, so **a dish, a size or an option keeps its id**: a cart, a group's round, a favourite or a reward that points at one still does. Each publish raises `version` and is in the audit log.
- **Taking a menu down.** `take_down_menu` hides a live menu from guests and loses nothing: its draft, with whatever was changed in it, becomes a menu that is not live, to publish again later. The old live rows stay, archived, because orders and rewards point at them; a menu brought back has new ids.
- **Availability belongs to the live menu.** `set_dish_availability` works on a live dish or its copy in a draft, changes the live menu at once, and publishing never touches it. "Sold out today" ends at 05:00 where the restaurant is, so a late night stays one day. `availability_windows` ("Lunch, 11:00 to 15:00") also count at once, for every section that uses them (Q109).
- **Limits** (`private.menu_limits()`, shared `MENU_LIMITS`): 10 menus, and in each 50 sections, 500 dishes and 100 choices; on one dish 20 sizes and 10 choices; 50 options in a choice.

## Importing a menu (W3)

An owner or manager gives the files of a menu they already have (a PDF, photos, a CSV or an Excel file) and gets a draft (migration `20261227090000_menu_imports`). How Claude reads them is in docs/AI.md, "Menu import". The web server does the reading; the database is its queue, keeps what was read, and writes the draft.

- **Starting.** `start_menu_import` answers with the path of each file in the private bucket `menu-imports` (25 MB a file, 10 files). Nobody signed in has any access to the bucket: the server makes an address for each file that takes one upload. The page makes the import's id and keeps it for retries, so a lost answer starts nothing twice.
- **One server at a time.** `lease_menu_import` gives the import to whoever asks, for one minute, with the parts already asked for; `hold_menu_import` makes it another minute. A server that stops halfway lets the minute run out, and the page, which sees `waiting` in `get_menu_import`, asks the server to go on. Five such servers and the import fails.
- **Parts** (`menu_import_parts`): one request to Claude each. The first gives the outline of a file, the others the dishes of a few sections. Each answer is kept as soon as it is there, so nothing is read, or paid for, twice. A part says what went wrong, never what a menu said.
- **Finishing.** `finish_menu_import` writes every menu as a draft in one transaction and ends the import. A dish the reader was not sure of has `needs_review` and `review_reasons` (`price`, `name`, `description`, `sizes`, `choices`, `tags`, `twice`), and publishing refuses it until the owner looked at it. **Every tag is a suggestion of the AI and unconfirmed**, so guests see "Ask staff" until the owner confirms it. The draft remembers its import (`source_import_id`).
- **Checking.** Saving a dish takes its mark off, and `mark_dishes_reviewed` does so for dishes the owner agrees with as they were read. Neither the mark nor taking it off says anything about tags: they stay unconfirmed until the owner confirms them.
- **When it goes wrong.** `fail_menu_import` keeps the reason (`MENU_IMPORT_ERRORS` in the shared package) and what was read. `retry_menu_import` reads the same files again, three times at most.
- **Limits.** 10 imports a day for a restaurant and 40 for all of them together, because each costs money to read. The spending limit on the Claude key is the last stop (RUNBOOK, "Menu import").
- **Files are kept for 30 days**, then the daily job deletes them (`old_menu_import_files`, `forget_menu_import_files`). The import's row stays, with its model, tokens, cost and time.

## Opening a restaurant (W9)

What stands between a menu and the first guest (migration `20261228090000_opening`): the tables with their QR codes, the welcome gift, and the step that makes a draft live. `get_opening` gives the pages all of it, and every change answers with it again.

- **Tables and their codes.** `add_tables` takes names and gives each table a code. A name that is there already is left alone, so sending the same list twice changes nothing. Names are compared without case, up to 200 tables (`private.max_tables()`, shared `MAX_TABLES`).
- **A printed code keeps working.** `rename_table` leaves the code as it is. `remove_table` only makes the table inactive: its code leads nowhere until a table with the same name is added, which brings the same table and code back. Orders keep the table's name they were sent with.
- **The whole restaurant** has one code of the kind `counter` (`add_counter_code`), for the counter, the door or a place without table service.
- **The welcome gift** is the one active offer of the kind `welcome`. `save_welcome_gift` writes it; gifts already given keep their own words and rules.
- **Opening.** `open_restaurant` is the only way to `live`, and only for the owner. It needs a city, a province, opening hours and a published menu with a dish on it (`private.opening_needs()`); the gift and the codes can wait. It keeps the first time in `opened_at` and goes in the audit log.

## The dashboard's numbers (W9)

How a restaurant is doing (migration `20261229090000_restaurant_numbers`), for the dashboard's home page. `get_restaurant_numbers` answers with the last 7, 30 or 90 days, as many days before them, and what the page needs to say what to do next. It names no guest.

- **A day is the restaurant's own**, from midnight to midnight in its time zone, and today counts.
- **Scans and visits by day.** Before this, both were only added up. `resolve_qr_code` now also counts in `private.scan_days`, and `private.record_visit` writes each visit in `private.visit_days`, with whether the guest had been there before. Nobody but these functions reads or writes the two tables. Of the visits made earlier only each guest's last one has a day; earlier scans have none. An owner trying a code before opening is not counted by day.
- **What each number is.** `new_guests` are the guests who joined in those days. `visitors` are guests who were there, each once however often they came, and `returning` are those of them who had been before. Claimed rewards count on the day they were given and used ones on the day they were redeemed, so the two can be about different rewards; one that was taken back is neither. Orders leave out the cancelled ones, and their total is before tax and tip.
- **What to do next** (`next`): whether there are codes, whether one was ever scanned, the gift, rewards for points, staff with a PIN, and how many rewards guests hold right now. The page picks the first thing that is missing (`nextStep` in `lib/dashboard/home-flow.ts`).

## A restaurant's settings (W9)

What the dashboard's settings page shows and changes (migration `20261230090000_restaurant_settings`). `get_restaurant_settings` gives the page all of it, and every change answers with it again. The name, the address, the hours and the colors are saved as in setup, through the column grants.

- **How guests order.** `save_ordering` sets `ordering_mode`. Without orders through Abar (`loyalty_only`) guests get the menu, the rewards and a link, which is then required (`external_order_url`, https only). The link is cleared when ordering comes back on, because the guest's page offers it whenever Abar takes no orders, also while the restaurant is closed for a while.
- **Where guests can order.** Not in Quebec, until Revenu Québec has said what applies to orders placed through Abar (OPEN_QUESTIONS 36). `private.region_takes_orders` is the one place that says so (shared `REGIONS_WITHOUT_ORDERS`; a test compares the two), and it reads the province however it is typed. The trigger `hold_ordering` keeps a restaurant there on `loyalty_only`, whoever writes the row, and a check holds it if the trigger is ever off; everything that starts an order already refuses `loyalty_only`. The link to order elsewhere is optional there, because nobody chose to send guests away. A province picked by mistake gives ordering back when it is corrected, unless the owner gave a link. `save_ordering` answers `not_in_region`, and the pages are told by `can_take_orders` (`get_restaurant_settings`) and `takes_orders` (`get_opening`, for the words on the cards). **To open ordering there:** a migration that takes the province out of the function, and sets `ordering_mode` back to `abar_screen` for the restaurants there without a link, in the same transaction (without a link the check refuses `loyalty_only` from then on); and the shared list with it.
- **Closing for a while.** `set_restaurant_paused` moves a restaurant between `live` and `paused`, for managers too. Paused, guests still see the menu and keep their rewards and points, and nothing new starts: no order, no welcome gift. Orders already sent are finished as usual. A draft is refused (`not_open`): `open_restaurant` is the only way to open for the first time.
- **Signing a screen out.** `sign_out_screen` revokes a device and ends its staff unlock. The tablet asks for its orders every 30 seconds, and shows that it is signed out with the next question.
- **Deleting.** `delete_restaurant` is for an owner who types the name, and waits while an order or a group's bill is open. It hides the restaurant: the status goes back to `draft` with `deleted_at`, its members and screens go, and a menu being read is not read to its end. A check keeps a deleted restaurant a draft. Its rows stay, because consents, orders, points and the audit log are records. The audit log keeps who ran it, its status and its address, which is what bringing it back takes (RUNBOOK, "A deleted restaurant"). An address guests know is never given to another restaurant; the address of a draft that never opened is free again.
- **The audit log** gets `restaurant.ordering_changed`, `restaurant.paused`, `restaurant.resumed`, `restaurant.deleted`, `restaurant.order_any_time_changed`, `restaurant.halal_changed` and `device.signed_out`.

### A halal restaurant

Shajeed, 2026-12-30: one switch for a restaurant whose whole menu is halal, in place of a mark on every dish (migration `20270114090000_whole_menu_halal`).

- **Two columns:** `restaurants.whole_menu_halal`, the switch, and `restaurants.halal_certified_by`, who certified the food. The name is optional for now (Shajeed, 2026-12-30), and there is none while the switch is off (a check). Canada's Food and Drug Regulations (B.01.050) want it wherever food is called halal, so the settings ask for it and say why (OPEN_QUESTIONS 141).
- **Whose word it is.** The restaurant's own: Abar does not check a certificate, and no page may look as if it did (no check mark, "The restaurant says"). `save_halal(restaurant, on, name)` is the only way to write it, for the restaurant's members; switched off, the name goes too. It keeps the name on one line, at most 80 characters (shared `MAX_HALAL_CERTIFIER_LENGTH`), and an empty one as null. The audit log keeps each change, with the name, who said it and when (`restaurant.halal_changed`).
- **What guests get.** `get_restaurant_profile` and `get_published_menu` answer both. The website and the app show "100% Halal" in the restaurant's header with "Certified by ...", or "Stated by the restaurant" without a name, and the menu chat answers from it (docs/AI.md, "Safety").
- **What it does not say.** Nothing about allergens or any other diet. A dish's own tags stay as they are, and one that the kitchen marked to ask about halal stays one to ask about.
- **Dishes to look at.** `get_restaurant_settings().halal.dishes_to_check` names up to ten dishes on the live menus that name pork or alcohol (`private.names_pork_or_alcohol`, English and some French) or are marked to ask about halal. It only asks the owner to look, since "turkey bacon" may well be halal. It stops nothing, and guests never see it.

### Test restaurants

Shajeed, 2026-12-27: orders have to be tried at night too, when a restaurant is closed (migration `20270111090000_order_any_time`).

- **The list** is `private.test_restaurants`, one row for each restaurant that is only for trying things out. Nobody but the database reads or writes it, so no owner can put a restaurant on it: the team does, by hand (RUNBOOK, "Test restaurants"). The migration added the ones whose name ended in "(Test)" that day; a name does nothing after that.
- **The switch** is `order_any_time`, off at first. `set_order_any_time` changes it, for the restaurant's members, and answers `not_found` for a restaurant that is not on the list. `get_restaurant_settings` answers `order_any_time` as null for those, and the dashboard then shows no switch.
- **While it is on,** `private.order_refusal` never says `restaurant_closed` and `private.price_order_lines` never says `not_available_now`, for an order alone and for a group. Everything else that stops an order still does: closed for a while, ordering off, a dish sold out or switched off.
- **Guests are not told the times either:** `get_restaurant_profile` answers with no hours, as for a restaurant that has not entered any, and `get_published_menu` with no times on its sections (`private.without_times`). So the website, every version of the app and the menu chat follow the switch without knowing of it. The restaurant's own hours stay as they are, and the dashboard keeps showing them.
- A new rule about the time of day that stops an order asks `private.order_any_time(restaurant)` too.

## The team's panel

The Abar team's own panel (Tekmadev/abar-admin, for the people who build Abar, never for restaurants) reads and changes everything through the `team_*` functions of migration `20270107090000_team_panel`. It holds no secret key: each call carries the token of the person signed in, and the database decides. Anyone may call the functions; `private.team_guard` answers all but the team with 42501 and a message the panel acts on.

- **Getting in** takes all of this, checked on every call: a row in `private.team_members` that was not removed (else `team_none`), a session that still exists in `auth.sessions` (else `team_none`, so signing a device out works at once and not when its token runs out), and an authenticator app's code, read from the token's `aal` and `amr` (else `team_code`).
- **How long a code lasts:** twelve hours, or thirty days on a device its person chose to trust (`team_start_session`, which itself needs a code from the last ten minutes). The trust belongs to the session: signing out ends it.
- **Owners and viewers.** A viewer looks at lists and numbers, never at anyone's contact details, and changes nothing (`team_owner_only`).
- **Risky actions** need a code typed in the last ten minutes, on trusted devices too (`team_fresh_code`): erasing a sign-up, closing or opening a restaurant, its points rate, bringing a deleted one back, and adding or removing somebody.
- **Joining the team.** `team_add_member` takes only an account made for the panel and never signed in with: signing up is open on this project, so an account that is already in use could belong to anyone who typed that email. Nobody removes themselves, so an owner always stays. The first owner is added by hand (RUNBOOK, "The team's panel").
- **The log** (`private.team_log`) is only ever added to, which a trigger holds. It names the team member and the id of what they touched, never a guest's or a sign-up's details, so erasing a sign-up leaves none behind. A change to a restaurant is also in that restaurant's own `audit_log`, with `by: abar`.
- **Sign-ups** (`restaurant_leads`) stay as they were sent. The team's status, star and notes are apart, in `private.lead_work` and `private.lead_notes`, and go with the sign-up. Lists show the restaurant only; `team_open_lead_contact` gives the person's name, email and phone, and logs it. Only an owner finds a sign-up by its email.
- **Restaurants.** `team_set_restaurant_paused` does what the owner's own switch does, so the owner can switch it back. `team_restore_restaurant` brings back one that `delete_restaurant` hid, closed, with the people who still have an account; it refuses when no owner is left (`no_owner`).

## Placing an order (W6)

Migration `20261216070000_place_order` lets a diner place an order at the table and follow it live, from the web and the app. Signed-in accounts and anonymous sessions can both order; nobody needs to sign up first.

| Function                 | Who                               | Returns                                                                                                                                                                                                               |
| ------------------------ | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `place_order(p_order)`   | signed in, anonymous sessions too | `{ ok: true, replayed, order }` or `{ ok: false, issues }` (shared `PlaceOrderResult`). `p_order` is the shared `PlaceOrderInput` as JSON, camelCase.                                                                 |
| `get_my_order(order_id)` | signed in, anonymous sessions too | The caller's own order, or a round of a group they were in, with its lines (shared `PlacedOrder`), or null for anyone else's order or an unknown id. Restaurant members read orders through the tables and their RLS. |

- **The server prices every order.** `place_order` loads the restaurant's published menu itself and prices each line the way the shared `priceCart` does: the variant's price (or the base price), plus each choice (the first `free_quantity` of a group's choices that cost extra are free), times the quantity. The client sends ids and quantities only. A payload with any key the schema does not list, a price, a quantity outside 1 to 99, a key that is not a UUID or an unknown channel raises `22023`: that is a client bug, not something the diner can fix.
- **Issues.** Anything the diner can fix comes back as `issues`, every one found at once, with the codes of the shared `PLACE_ORDER_ISSUE_CODES` (copy under `cartIssue`): the cart's own (`item_not_found`, `item_unavailable`, `item_sold_out` with `until`, `not_available_now` with `section`, the size and choice problems, `cart_empty`, `subtotal_too_large`) and the order's (`restaurant_unavailable`, `ordering_off`, `restaurant_closed`, `table_not_found`, `table_required`, `too_many_orders`). `line` is the line's index, or -1 for the whole order. The restaurant checks come first and stop there.
- **The restaurant** must be `live` (a paused restaurant shows its menu but takes no orders), take orders through Abar (`ordering_mode` not `loyalty_only`), and be open: `hours` checked in the restaurant's time zone, a close at or before the open meaning after midnight. A restaurant with no readable hours is treated as open (docs/OPEN_QUESTIONS.md). A section with an availability window is served only inside it, the same rule.
- **The table.** `tableId` (from the QR code) wins; otherwise `tableLabel` (typed) matches an active table of the restaurant, case and spaces at the ends aside. An unknown or inactive table, or another restaurant's, is `table_not_found`. A restaurant with active tables needs one (`table_required`). One that has not set up its tables takes orders with or without a number, and keeps a typed number as the diner wrote it (trimmed) in `table_label`, with no `table_id`.
- **Idempotency.** Each checkout attempt sends a fresh `idempotencyKey`. A transaction lock on the account and key makes retries wait for the first attempt, and a key already used answers `replayed: true` with the order placed the first time. Retries are answered even past the rate limit.
- **Rate limit.** At most 5 orders per account in 10 minutes (`too_many_orders`, shared `ORDER_RATE_LIMIT`).
- **Limits.** One unit of a line costs at most $100,000 with its choices (the `order_items` check) and an order at most $1,000,000 (`subtotal_too_large`).
- **What it writes.** The order (with the caller's guest profile when they have one, the table's id and label, the trimmed notes, the menu's currency and the subtotal), its lines in the order sent, with snapshots of the dish, size and choices as priced, and, at a restaurant that prints (`abar_screen_printer`), a queued `print_jobs` row for each of its printers. The order triggers assign the daily number and write the first `order_events` row.
- **Live updates.** Trigger `orders_broadcast` sends every new order and every change over Realtime with `realtime.send`, privately, to `order:<order id>` (the diner) and `orders:<restaurant id>` (the restaurant's members). The payload is `{ operation, record }` (shared `OrderBroadcast`): the number, status, subtotal, currency, table and cancel reason, never the diner, the notes or the lines. A policy on `realtime.messages` lets a signed-in session join only its own order's channel, or its restaurant's channel when it is a member (`private.can_join_topic`); nobody can send on these channels. The web reads the status through `get_my_order` from its server instead, because its sessions live in an httpOnly cookie (docs/OPEN_QUESTIONS.md).

## Group orders (W6c)

Migration `20261223090000_group_orders`. Friends at one table order together from their own phones, in the app only. `docs/GROUP_ORDERING.md` has the rules and every function with its answers; this is how the database keeps them.

- **Where it is.** `private.group_orders`, `group_members`, `group_lines` and `group_round_members`, which no client can read or write. Everything goes through functions for signed-in guests, and each one begins by finding the caller's place in the group (`private.open_group`). Someone who is not in it gets `not_found`, whether the group exists or not.
- **One change at a time.** Every change locks the group's row first, so two guests adding a dish at once both keep it, and a dish added while the host sends is in that round or still waiting. A guest's way into a group also takes an advisory lock of their own, before the group's row, so they are never in two groups. `scripts/group-race.mjs` (`pnpm test:race`) proves it with real connections.
- **Two versions.** `version` rises with every change and is what Realtime sends. `cart_version` rises only when a dish comes, goes or changes: `send_group_order` takes the one the host checked and answers `changed` when it is no longer that one, so nobody sends a dish they did not see.
- **Time.** A lock ends by itself (`locked_until`), and a group ends four hours after its last change. Both are worked out when somebody asks (`private.group_status`), so no job is needed. Dishes nobody sent are deleted when the group is ended, or else when the next group starts at that restaurant.
- **A round is an ordinary order**, with `group_id` and `group_round`, sent by the host. `place_order` and `send_group_order` share the checks of the restaurant (`private.order_refusal`), the pricing (`private.price_order_lines`) and the writing (`private.insert_order`). Each `order_items` row has `group_member_id` and `for_everyone`.
- **Who reads a round.** `get_my_order`, `get_my_orders` (for those who were there when it was sent) and the topic `order:<order id>`: the members of that round, and those in the group now. Notes on a dish are left out for everyone but its writer and the restaurant, and `has_note` says that there is one. The host cannot read a round's lines from `order_items` either, since the notes are in them.
- **Parts.** `private.group_round_parts` gives each guest's part of one round: their own dishes and an equal part of the dishes for everyone, among those who were there. `private.group_bill_parts` splits the whole bill the way the host chose. Both are whole cents that add up; cents left over go to the lowest seats.
- **Points and visits** follow the round's parts: when it is served, `private.count_served_order` gives each guest their own points and visit, whoever pays. `points_ledger` allows one `order` line per order and guest.
- **Live.** `group:<group id>`, private, for members and those asking: `{ version, kind }` and nothing else (shared `GroupBroadcast`). A round that moves on the Orders screen is sent there too.
- **A deleted account** leaves its rows without a guest: the dishes and the parts stay right, the name is gone.

Migration `20261224090000_group_orders_screen` adds the staff's side, on the Orders screen.

- **On the board.** `get_orders_board()` has `groups` (shared `BoardGroup`): what a member reads of a group, without the dishes being chosen, the link's code and who is asking to join. A group is there from its first round that is not cancelled, also after its host ended it, since its bill may still be open. It goes when staff close it (`group_orders.cleared_at`) or when nothing has changed in it for four hours (`private.group_on_board`).
- **Who has paid.** `set_group_member_paid` notes the amount of the part the staff saw (`group_members.paid_cents`), never a plain yes: another part by then answers `changed`, and a round that comes after the tick shows as still to pay. No money moves through Abar, and the tick changes no points.
- **Closing.** `close_group_from_screen` ends the group for its guests, as the host can, and sets `cleared_at`. Rounds still in the kitchen go on.
- **Who may.** An active screen of the group's restaurant, or a signed-in member of it (`private.open_board_group`). Everyone else gets `not_found`.
- **Live.** The message `group` on `orders:<restaurant id>`, with the group's id only, when the split, the typed total, a tick, the host or the end changes. Choosing dishes sends the screen nothing.

## The Orders screen (W6b)

Migration `20261216090000_orders_screen` turns a tablet into a restaurant's Orders screen (screen D1, `orders.abar.food`).

- **A device is a session.** An owner or manager signs in on the tablet with their phone. The website asks `start_device_pairing(restaurant_id, label)` for a one-time code as them (64 hex characters, kept only as a SHA-256 hash in `private.device_pairings`, ten minutes, shared `DEVICE_PAIRING_MINUTES`), signs the owner out on that device, signs the tablet in with an anonymous session of its own and redeems the code as that session with `complete_device_pairing(code)`. That makes a `devices` row with `auth_user_id` set to the session, and an `audit_log` row (`device.paired`). From then on `private.current_device()` is the caller's active device, if any. The website keeps the session in the httpOnly `abar_device` cookie and refreshes it (`proxy.ts`), so the screen stays signed in for months.
- **Pairing rules.** Only a member with the owner or manager role can start one, for a label of 1 to 60 characters (trimmed). A code works once, only within its ten minutes, only for an anonymous session that is not a screen already, and only while the person who made it still runs the restaurant; otherwise the answer is `expired`, `not_anonymous` or `already_paired` (shared `DEVICE_PAIRING_ERRORS`).
- **The board.** `get_orders_board()` is null unless the caller is an active screen. Otherwise: the restaurant's name, slug, logo, theme, time zone and currency, the screen's own id and name, `active` (new, accepted, preparing and ready orders from the last day, oldest first, as a kitchen works through them: a new order joins at the end, so the cards already on screen stay put), `done` (today's served and cancelled orders in the restaurant's time zone, latest first, at most 100, shared `MAX_DONE_ORDERS_ON_BOARD`), `done_count` (all of today's), `groups` (each table's group with its bill, see Group orders) and `server_time` (for ages like "3 min"). Each order has the shape of `get_my_order()` (`PlacedOrder`). Reading it marks the screen seen (`last_seen_at`, at most once a minute).
- **Moving an order.** `set_order_status(order_id, from, to, reason)` acts as a screen of the order's restaurant, or as one of its members. `from` is the status the screen showed, so two screens tapping at once cannot both act. Answers: `{ ok: true, order }`, or `{ ok: false, error }` with `not_found` (no such order for the caller), `changed` (it moved meanwhile; `order` is how it is now), `not_allowed` (not a step from `from`, shared `ORDER_TRANSITIONS`) or `reason_required` (cancelling needs 1 to 200 characters for the diner). The order's events record the device (`order_events.actor_device_id`).
- **Live.** A screen may join its restaurant's private Realtime topic `orders:<restaurant id>` (`private.can_join_topic`), which `orders_broadcast` already sends every new order and change to. The screen reads the board again on each message, every 30 seconds, and when it comes back online.
- **Signing out.** `leave_orders_screen()` revokes the caller's device (`revoked_at`, `device.left` in the audit log). Revoking a device in the dashboard (W7) will do the same. A revoked screen reads no board, moves no order and joins no topic.

## Order alerts (W8a)

Migration `20261222090000_order_alerts`. When an Orders screen accepts an order, marks it ready or cancels it, the guest's phone gets a notification. The web server sends it (`apps/web/lib/push`), once the screen has its answer, through Expo's push service. The service role alone may call these functions; with `begin_reward_reminders` (Reminders, below) they are the only way a push token leaves the database.

1. `begin_order_alert(order_id, status)` returns what the notification says (`daily_number`, `restaurant_name`) and the phones to tell: those registered to the account that ordered, on the web or in the app, ten at most. For a group's round they are the phones of everyone who was there when it was sent and is still in the group, four each, and `pager` is true only for the host's, the ones that ring when it is ready. It returns null for any other step, when the order is no longer at that step, when there is no phone, and when the alert was begun before. `private.order_alerts` has one row per order and step, so a guest is told once, also when two servers try.
2. `record_push_tickets(tickets, unregistered)` keeps Expo's ticket numbers in `private.push_tickets` and sets `disabled_at` on phones Expo refused because the app is gone.
3. `get_due_push_tickets()` returns tickets sent at least 15 minutes ago, when Expo has their receipts, and deletes those older than 25 hours, when it no longer does. The server reads the receipts after sending the next alert, and once a day in the keep-alive job, for the ones no alert came after.
4. `finish_push_tickets(checked, unregistered)` deletes tickets whose receipts were read and disables phones that no longer have the app, unless the app was opened on that phone after the notification was sent.

**What a notification holds.** The restaurant's name, the order's number and `data` for the app to open the order, with `rings` true on a phone that should ring (shared `OrderPushData`). Never the dishes, the price or the reason an order was cancelled: staff type the reason, and a locked phone shows notifications to anyone near it.

**If sending fails,** it is tried three times within a few seconds, then reported to Sentry (area `order-alerts`) and not sent later: an old "ready" is worse than none. The app's order screen shows the step live in any case.

## Reminders (W8b)

Migration `20270108090000_reward_reminders`. Once a day the website reminds guests of the rewards they have, on phones with the app. Four kinds: a gift for the next visit can be used from now on (`ready`), a reward is about to end (`expiring`), a birthday gift is there (`birthday`, migration `20270110090000_birthday_gift`), and a restaurant misses a guest and has a gift for them (`winback`, migration `20270115090000_win_back`). `apps/web/lib/push/reward-reminders.ts` sends them; the database decides everything else, so no copy of the server can get it wrong. The service role alone may call these functions.

1. `begin_reward_reminders(limit)` finds what is due, writes each as a row in `messages` (`push_only`, `sending`, template `reward_` and the kind, `payload` the reward's id) and returns it with the phones to tell, ten at most, and what the notification says. The server asks again until the list is empty.
2. `finish_reward_reminders(sent, failed)` says which ones Expo took for at least one phone. A `sent` one is never sent again. A `failed` one is tried again the next day while it still counts, as the same row. One the server never spoke of (it stopped half-way) stays `sending` and is not sent again: better one reminder too few than the same one twice.

**Who is reminded.** All of this has to hold:

- The reward is active, can be used now and has not ended, at a restaurant that is `live` (one that closed for a while sends none).
- `expiring`: seven days before the end by the restaurant's calendar, or as many as the restaurant's `expiry_reminder` automation says (`daysBefore`), but never earlier than half-way through the time the guest has. `ready`: only for a reward that had to wait (`starts_at`), in the first two days. `birthday`: until the birthday, seven days. `winback`: for seven days after the gift, unless the guest came back, or took back their yes to the restaurant's offers.
- The guest's latest answer to Abar's own push statement (`push-2026-12`, no restaurant) is yes, and they have a phone that still has the app (`private.takes_notifications`).
- It is between 9 in the morning and 9 in the evening at the restaurant (`private.in_message_hours`).
- The guest had no message from this restaurant in the last three days, and none from any restaurant in the last 20 hours (`private.heard_lately`). Of several rewards the one that ends first goes first.

**Switching them off.** A restaurant without an `automations` row for `expiry_reminder` has reminders on; a row with `enabled = false` switches `ready` and `expiring` off. The owner has a switch for it on the Rewards page (`set_reminders`). News of a birthday or win-back gift is part of the gift and stops with it. For every restaurant at once, the gifts too: `automations` in `private.feature_switches`.

**What a notification holds.** What the guest gets, the restaurant's name, the days left or the last day, and `data` for the app to open the reward (shared `RewardPushData`). Not the reward's code: a locked phone shows notifications to anyone near it.

**When.** `/api/cron/reminders` runs between 17:00 and 18:00 UTC (`apps/web/vercel.json`), which is daytime in every Canadian time zone, summer and winter. Vercel's free plan allows a job once a day at most.

`390_reward_reminders.test.sql` plays the days one after the other with `private.reward_reminders(now, limit)`, the same function with the moment as a parameter.

## Birthday gifts (W8c)

Migration `20270110090000_birthday_gift`. An owner can set a gift for guests' birthdays on the Rewards page. It is an offer of kind `birthday`, one active at a time in a restaurant (`offers_one_active_birthday`), and without one nobody gets anything.

**Who gets it.** `give_birthday_gifts(limit)`, for the service role alone, runs in the same daily job as the reminders and before them. A guest gets the gift when all of this holds:

- They told Abar their birthday (its month and day; a year is not looked at), and it is within seven days by the restaurant's calendar. Someone born on February 29 has it on the 28th in other years (`private.next_birthday`).
- They have been at the restaurant: `visit_count` is above 0, so an order the kitchen took or a bill.
- The restaurant is `live`.
- They had no birthday gift from this restaurant in the last 300 days. That is once a year, and changing the birthday on the account brings no second one.

**What they get** is an ordinary reward with the offer's rules (`private.offer_rules`). It can be used at once, and its days count from the birthday: with 14 days, until the end of the 14th day after it. Changing or stopping the gift leaves the ones already given as they are.

**The owner's side.** `get_automations(restaurant)` answers `{ birthday_gift, winback_gift, reminders }` (shared `RestaurantAutomations`), and so do `save_birthday_gift(restaurant, gift)`, where null stops it, and `set_reminders(restaurant, enabled)`. All three are for the restaurant's own members. Starting a stopped gift again uses the same offer.

`410_birthday_gift.test.sql` plays the days with `private.give_birthday_gifts(now, limit)`.

## Win-back gifts (W8d)

Migration `20270115090000_win_back`. An owner can set a gift for guests who stopped coming, and after how many days without a visit they get it: 7 to 365, 30 at first (shared `WINBACK_DAYS`). It is an offer of kind `winback`, one active at a time in a restaurant (`offers_one_active_winback`); the days are `daysSinceVisit` in the `winback` row of `automations`, which also has to be on.

**A yes of its own.** "We miss you" with a gift is a restaurant's advertising, so it goes only to guests whose latest answer to that restaurant's offers by notification is yes (`private.agreed_to_offers`), on top of the yes to Abar's notifications. The app alone asks for it, since Apple wants that yes, and a way to take it back, in the app itself (App Review Guidelines, 4.5.4): `offers-push-2026-12` on the account screen, `promo-app-push-2026-12` in the app's offers box. The website's box covers texts and emails, as before.

**Who gets it.** `give_winback_gifts(limit)`, for the service role alone, runs in the daily job after the birthday gifts and before the reminders. A guest gets the gift when all of this holds:

- They have been at the restaurant (`visit_count` above 0), last at least that many days ago by its calendar, and the restaurant is `live`.
- They said yes, and could be told right now: the hours, the phone and the limits of Reminders. A gift nobody hears of brings nobody back.
- They had no win-back gift from this restaurant since that last visit, nor in the last 180 days, so that staying away never pays. And none from any restaurant in the last 20 hours: of several, the one they were at last goes first.
- No other reward waits for them there: the end of that one is what they hear about.
- They have no order there that the kitchen has yet to take.

**What they get** is an ordinary reward with the offer's rules, to use at once and until the end of the last day: with 14 days, the 14th day after today. Changing or stopping the gift leaves the ones already given as they are.

**The owner's side.** `save_winback_gift(restaurant, gift)`, where null stops it, answers like `get_automations`, which has `winback_gift` with `days_since_visit`. It and `save_birthday_gift` share `private.save_gift`.

`430_win_back.test.sql` plays the days with `private.give_winback_gifts(now, limit)`.

## Staff and redeeming

Migrations `20261218180000_staff_redeem` and `20261219090000_account_code` (W7). Staff redeem a guest's reward or give points for a bill on the restaurant's Orders screen, and owners and managers decide who may. Every decision is the database's: the PIN, the reward's rules, the limits and that a code works once.

### PINs

- A PIN is 4 to 6 digits, stored as a bcrypt hash and unique within the restaurant, because the PIN alone says who is at the screen. The PINs people try first are refused (one digit repeated, digits counting up or down). At most 50 people have one. The shared constants and rules (`STAFF_PIN_*`, `isStaffPin`, `isEasyPin`) are checked against the migration.
- `remove_staff` sets `staff.active` to false: the PIN's hash is deleted and any screen the person had unlocked locks at once. Their name stays on what they redeemed. `set_staff_pin` brings them back.
- Adding, changing and removing people is written to `audit_log` (`staff.added`, `staff.pin_set`, `staff.removed`), without the PIN.

### Unlocking a screen

`unlock_redeem(pin)` writes one row per device in `private.staff_unlocks`. It lasts five minutes and every check or redemption starts the five minutes again; `lock_redeem()`, leaving the page, a new PIN and removing the person end it. Revoking the device (or `leave_orders_screen`) ends it too, since a revoked device is no longer a screen.

### Checking and redeeming

1. `check_reward(code)` looks the code up at the screen's own restaurant. Another restaurant's code is `not_found`, the same as one that never existed. Staff see the reward, its rules, and the guest's first name and visits there: nothing else about the guest.
2. `redeem_reward(code)` runs the same checks again with the reward's row locked, so of several tablets redeeming one code at the same moment exactly one succeeds and the others get `already_redeemed`. `scripts/redeem-race.mjs` proves it with real connections.
3. The rules come from `rewards.rules_snapshot`, in the restaurant's time zone (`private.reward_refusal`, the same cases as the shared `checkRedeemable`). Abar does not see bills, so a minimum spend is a question for staff: `confirm_min_spend` until they say yes.

### Points for a bill

A guest who did not order with Abar shows the QR code of their account (Shajeed, 2026-12-18). Staff scan it on the unlocked screen, type the bill and the guest has the points.

1. **The account code** (`private.account_codes`, `get_my_account_code()`): 8 characters of the reward code alphabet, one per guest for every restaurant. The QR code holds `abar://guest/<code>` (shared `accountQrPayload`). It only lets staff give points, so a photo of someone's code can do them no harm.
2. `find_guest(code)` shows staff the guest's first name, visits and points at this restaurant, nothing else, with what they ordered through Abar on this visit (`order_cents`), what their whole table ordered when they were in a group (`table_order_cents`) and a bill already typed on it.
3. `add_bill(code, amount_cents, request_id, again, for_table)` writes a `bills` row with who typed it, and a `points_ledger` line with reason `bill`. The amount is before tax and tip, at most $5,000 (`MAX_BILL_CENTS`). The guest's Abar orders from the last four hours come off it (`private.orders_for_bill`), since they earn their own points when served; With `for_table`, what everyone in their group had comes off too, so a host who pays for the table does not earn their friends' points again. `private.bill_orders` remembers the order and the guest, so the next bill does not take the same part off again. It counts the visit.
4. **Once per bill.** The screen makes a `request_id` for each bill and sends the same one when it tries again. Bills of one guest at one restaurant are taken one at a time (an advisory lock), and a second one within four hours answers `confirm_again` until staff say it is another bill, so two tablets typing the same bill give its points once (`scripts/redeem-race.mjs`).
5. `undo_bill(bill_id)` takes the points back for ten minutes (`BILL_UNDO_MINUTES`), while the guest still has them. The bill stays, with `undone_at` and who undid it.

Guests read their own bills and members their restaurant's (RLS); only these functions write.

### Rewards for points

Each restaurant offers several rewards, each with its own price in points; the guest picks one (Shajeed, 2026-12-18). The form for the first one suggests 500 points for a café and 1,000 for a sit-down place (`FIRST_REWARD_POINTS`), and any later one starts at 1,000; the database knows only the price that is saved. Nothing is given by itself when a balance reaches a price.

1. **An offer with a price.** A reward for points is an `offers` row of the kind `custom` with a `points_price` (1 to 100,000). Its title says what the guest gets; its description may be empty. Clients cannot write the price: owners and managers go through `save_points_reward` and `set_points_reward_active`, up to 20 on offer at a time. `active` is the "on offer" switch, and nothing is deleted.
2. `get_my_points(slug)` gives a guest their balance at each restaurant with what they can get there, cheapest first, the ones they cannot afford yet too. Shared `nextPointsReward` picks the one their progress counts toward. A paused restaurant keeps the points and lists nothing.
3. `claim_points_reward(offer_id, points_price, request_id)` takes the points and gives the reward in one transaction. The guest sends the price they saw: another price answers `price_changed` and takes nothing. The balance is checked under a lock, so two purchases at once cannot spend the same points.
4. **Once per purchase.** The app makes a `request_id` for each tap on "Get it" and keeps it for retries: the same id answers with the same reward. One per guest in `rewards`, and one `points_ledger` line per reward (`reward_id`). `scripts/redeem-race.mjs` sends one purchase four times at once, and two purchases with points for one.
5. **What they hold is an ordinary reward**: a code, rules and an expiry (30 days unless the restaurant sets another number), redeemed by staff like a gift. `rewards.points_spent` says what it cost. Points do not come back when it expires.

A purchase needs a finished sign-up (`private.is_signed_up`), as the welcome gift does.

### Limits

| What          | Limit, per screen | Then                                                                     |
| ------------- | ----------------- | ------------------------------------------------------------------------ |
| Wrong PINs    | 5 in 15 minutes   | `rate_limited` with `retry_at`, the right PIN included                   |
| Unknown codes | 10 in 10 minutes  | `rate_limited` with `retry_at`. Reward and account codes count together. |

Tries are taken one at a time per screen (an advisory lock), so many at once cannot pass the limit. A right answer does not reset the count. `redemption_attempts` keeps every redemption and refusal; a wrong PIN is recorded as a wrong PIN, never the digits.

### Visits and points

- A visit counts once per guest and restaurant: a new one needs another local day and at least four hours since the last. Redeeming a reward, serving an order and typing a bill all count it (`private.record_visit`).
- The trigger `orders_count_visit` runs when an order becomes `served` and belongs to a guest: it counts the visit and, when the restaurant has the `loyalty_points` feature, adds a `points_ledger` line with reason `order` for the order's subtotal (`private.points_for_spend`). A unique index keeps it to one line per order. An order placed without an account has no guest, so it earns nothing.

### Live updates

A change of a reward's status is broadcast on the private Realtime topic `reward:<reward id>` as `{ operation: 'UPDATE', record: { id, restaurant_id, status, redeemed_at } }` (shared `rewardTopic`, `RewardBroadcast`). Only the guest who holds the reward can join it.

Every line of the points ledger is broadcast on `points:<guest id>` as `{ operation: 'INSERT', record: { restaurant_id, delta, reason, points_balance } }` (shared `pointsTopic`, `PointsBroadcast`), so a guest sees their points arrive while the cashier is still there. Only that guest can join it.

## The menu chat

A diner asks about a restaurant's menu and the `menu-chat` Edge Function answers (docs/AI.md). Only the function calls what is here, as the service role. Nobody else reads the conversations: not the restaurant, nor the guest who had them (`020_rls_visibility`).

1. `begin_menu_chat(slug, user_id, address, session_id, question)` checks that the restaurant is live and has the `ai_menu_chat` feature, which is off for everyone while its switch is (below), then the limits (docs/AI.md, "Limits"), then keeps the question. It returns the conversation's id, how many questions are left, the saved diets and allergens, every earlier question in it and its last six answers. An answer of `{ ok: false, error }` keeps nothing.
2. `finish_menu_chat(...)` keeps the answer once: its outcome and topic, the dishes, why Claude's words were left out (`stopped_by`), the tokens by kind and how long it took.
3. `menu_chat_upkeep()` runs once a day from the web's keep-alive job. It deletes conversations 90 days after they began and returns the last day's tokens per model, for the cost check.

**What is kept about the person.** Phone numbers and email addresses are taken out of a question before it is stored or sent to Claude. A question can still say something about someone's health ("my son is allergic to peanuts"), so conversations are deleted after 90 days and no question reaches analytics or a log. A conversation is linked to a guest only where they have joined the restaurant.

**One switch for everyone.** `private.feature_switches` holds a feature that is on or off for every restaurant at once; a feature without a row is on. `private.has_feature()` reads it, so while `ai_menu_chat` is off `begin_menu_chat` refuses every question, from the website, the app or anyone calling the function, and `get_restaurant_profile().menu_chat` is false, which hides "Ask about the menu" on both. Nobody but the database reads the table; Shajeed changes it with one line of SQL (RUNBOOK, "Menu chat").

**Counting without an account.** Questions are counted by address, which is kept only as a hash made with that day's key (`private.chat_address_keys`, `private.chat_address_questions`). The key is deleted with the next day's upkeep, so the hashes cannot be matched to an address again. An IPv6 address counts as its /64 network.

## The account screen

Migration `20261216200000_account_settings` backs the app's "Your account" screen: the diner's details, Google sign-in, offers and notifications, and their orders.

| Function                                          | Who                               | Returns                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_my_account()`                                | signed in, not anonymous          | The screen in one call (shared `MyAccount`): first name, email, `email_confirmed`, `email_pending`, `email_pending_current_link`, phone, `phone_pending`, birthday `{ month, day, year }`, locale, `google { connected, email, can_disconnect }` and `consents { push, restaurants }`. Null when the account has no guest profile yet. |
| `get_my_orders(p_limit, p_before, p_active_only)` | signed in, anonymous sessions too | The orders the caller placed and the group rounds they were in, newest first (shared `MyOrders`): each a `PlacedOrder` with its restaurant's `name`, `slug` and `timezone`. `[]` when there are none.                                                                                                                                  |
| `get_my_ordered_before(p_restaurant_id)`          | signed in, anonymous sessions too | The dishes the caller ordered on at least 2 visits to that restaurant (shared `OrderedBefore`), most visits first, then the latest, at most 10. `[]` when there are none.                                                                                                                                                              |

### The account email

`guests.email` is the email Abar writes to. `guests.email_confirmed_at` says when it was confirmed, by Google or by the link Supabase Auth sends; it is null for an email typed at sign-up and never confirmed. The database keeps one rule, so no client can break it:

1. **Google's verified email wins.** When a Google sign-in is added to an account (`linkIdentity`, a first Google sign-in, or a merge ticket moving it), and Google verified its email (`identity_data.email_verified`), that email becomes the guest's email, confirmed, replacing a typed one.
2. **A new email takes effect after its link.** The app changes the email with Supabase Auth's `updateUser({ email })`, which keeps the new address in `auth.users.email_change` (shown as `email_pending`) and sends a link. When the link is opened, Supabase Auth makes it the account's email, and the guest's email follows, confirmed. The same happens for any newly confirmed `auth.users.email`. When the account already has a sign-in email (after Google, say), Supabase's secure email change (`double_confirm_changes`) also sends a link to that address, and the change waits for both; `email_pending_current_link` is true until the one sent to the current address is opened (`auth.users.email_change_token_current`).
3. **Disconnecting Google keeps the email.** Supabase Auth's `unlinkIdentity` clears its own sign-in email when no identity left carries it (so its security emails stop until an email is confirmed again); `guests.email` stays as it was.
4. **Everything else sets only an unconfirmed email.** `complete_sign_up` and `save_my_email` store a typed email, lowercased and unconfirmed, unless the account has a verified Google email (then that one, confirmed). They never replace a confirmed email. A Supabase Auth email confirmed before the profile existed does not count: with email confirmations off, Supabase Auth confirms an anonymous session's new email without sending a link. Diners cannot update `guests.email` themselves any more; `first_name`, the birthday, `locale` and `dietary_prefs` stay theirs to update directly.

How: the triggers `identities_google_added` (after insert on `auth.identities`, Google only), `identities_google_moved` (after a Google identity's `user_id` really changes; Supabase Auth rewrites every column when it saves an identity, so a sign-in does not count) and `users_email_confirmed` (after `auth.users.email` or `email_confirmed_at` changes to a confirmed email) call `private.sync_account_email`. It sets `abar.account_email_sync` for its own statement, the one way past the `guests_email_rule` trigger, which keeps a confirmed email and applies rule 4 to every other write. The triggers on `auth` tables never raise: an email the guest check refuses, or an account with no guest yet, is logged as a warning and skipped, so they never block a sign-in, a link or an email change. A check constraint keeps `email_confirmed_at` null without an email. The migration applied the rule once to existing guests.

### The phone number

The app changes the number with `updateUser({ phone })`, which keeps it in `auth.users.phone_change` (shown as `phone_pending`, with its plus) and texts a code; `verifyOtp` with type `phone_change` confirms it. The trigger `users_phone_confirmed` then copies the new number to `guests.phone_e164`, so the profile, its rewards and its visits stay with the account. A number the guest check refuses is skipped with a warning, as above.

### Google

`google.connected` is true when the account has a Google identity, `google.email` is that identity's email (the newest one's), and `can_disconnect` is true when the account has another way to sign in, which Supabase Auth's `unlinkIdentity` needs.

### Offers and notifications

`consents.push` is the Abar-wide notifications choice. `consents.restaurants` lists every restaurant the guest has joined (`guest_restaurants`), by name: `restaurant_id`, `name`, `slug`, and the latest `email`, `sms` and `push` choice for that restaurant. Each choice is `{ granted, wording_version }`, or null when the guest never answered (from `current_consents`). Offers are per restaurant: `update_consent` refuses a restaurant's wording (one whose text names `{restaurant}`: those of the sign-up box, which covers all its channels in one statement, and `offers-sms-2026-12`, `offers-email-2026-12` and `offers-push-2026-12` from the account screen, one statement per switch) without a restaurant (22023). Changes go through `update_consent` as before.

### Orders

`get_my_orders` reads the orders with the caller's `user_id`, like `get_my_order`, so an anonymous session sees the orders it placed. `p_limit` is 1 to 50 (default 20, shared `MAX_MY_ORDERS_PAGE`; anything outside is brought into that range). `p_before` returns only orders placed before that time, for the next page: pass the last order's `created_at`. `p_active_only` keeps new, accepted, preparing and ready orders (shared `ACTIVE_ORDER_STATUSES`), for Home.

`get_my_ordered_before` feeds the app's "Ordered before" at the top of a restaurant's menu. It stores nothing: it reads the guest's orders, which are kept as before. A visit is one of the caller's own orders that the kitchen took (accepted to served; shared `ORDERED_BEFORE_STATUSES`), or all the rounds of one group, where only the lines whose `group_member_id` is the caller's seat count, never those of the host or other members, even though the rounds carry the host's `user_id`. Two of a dish in one visit is one visit, and a line whose dish was deleted (`item_id` null) is skipped. A dish counts from 2 visits (`ORDERED_BEFORE_MIN_VISITS`), and the answer has at most 10 (`ORDERED_BEFORE_CANDIDATES`), so the app can show the first 3 still on the menu (`ORDERED_BEFORE_LIMIT`), each as its own section shows it.

## Deleting an account

Migration `20270116090000_delete_account` lets a guest delete their account, in the app and at `/delete-account`. The stores ask for both (App Review Guidelines, 5.1.1(v); Google Play, "account deletion requirements"). Nothing is kept aside, so it cannot be undone.

| Function                 | Who                               | Returns                                                                                                                                                                                                           |
| ------------------------ | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_account_deletion()` | signed in, not anonymous          | What to say before asking (shared `AccountDeletion`): `has_account` (false for a number that never signed up), `blocked` (why it cannot go now, or null), `rewards` still to use and `restaurants_with_points`.   |
| `delete_my_account()`    | signed in, anonymous sessions too | `{ ok: true }` once everything is gone, or `{ ok: false, error }` (shared `DeleteAccountResult`): `sign_in_again`, or what `blocked` says. The session it was called with is over. An Orders screen's is refused. |

The erasing itself is `private.erase_account(user_id)`, which only the team can call directly, for somebody who lost their number and wrote to us (RUNBOOK, "Deleting an account").

**What goes.** The guest's profile (name, number, email, birthday), their sign-in with its sessions, Google and phones, points, rewards, visits, consents, messages, recent restaurants, accepted terms, menu chats, dishes chosen in a group but never sent, and every note they typed on an order, a dish or a rating. The sign-ins the account took over (`redeem_merge_ticket`) go with it.

**What stays, without anybody's name.** Orders with their dishes and prices, bills, a group's rounds and parts, and a rating's stars: a restaurant needs them for its books. The dashboard's counts of guests and visits fall by this guest; sales do not. A phone number is not remembered either, so whoever signs up again is new and can get a welcome gift again (OPEN_QUESTIONS 139).

**What is in the way** (`private.account_deletion_blocked`), each one something its owner can end:

- `order_open`: the kitchen still has an order of theirs, from the last day.
- `group_open`: they sit in a group, or had something on a table's bill that is not settled.
- `restaurant`: they run a restaurant. It would be left without anyone.
- `team`: they are on the Abar team.

**Who is asking.** The sign-in must be less than ten minutes old (`private.account_deletion_time`, shared `ACCOUNT_DELETION_MINUTES`): a texted code, Google or a password. Supabase Auth writes the time in the token (`amr`), and refreshing the token does not change it. So an unlocked phone in someone else's hand is not enough.

**How.** It takes its locks in the order "What a first order gives" names, so staff who scan a reward or type a bill at that moment and this call wait for each other (`scripts/redeem-race.mjs`). It lifts the guard of the append-only tables for its own transaction, and tells no screen about old orders that lose their guest (`abar.deleting_account`). `440_delete_account.test.sql` looks for the guest in every column of every table afterwards, so **a new table that holds something about a guest** either goes with the guest (`on delete cascade`) or is handled here, or that test fails.

## Deferred to later phases

These are designed but not built in W1, because they belong to the feature that uses them. Until then the tables allow no client writes for them.

- Rewards bought with points: the next part of W7. Placing an order and the Orders screen arrived with W6, staff PINs, redemption and points for a bill with W7 (above). `devices.device_token_hash` is unused: Orders screens sign in as anonymous sessions instead.
- Consent changes from settings and the push primer, and push token registration, arrived early with app sign-in support (above). Claiming a welcome reward arrived with W4 (above).
- A cleanup job that deletes anonymous accounts once their things have moved (or after a long time unused), and old merge tickets.
- Guest lists and stats for owners. Messaging and the jobs worker (W8); order alerts came first (above). The chat log's purge after 90 days arrived with W5b (above).
- Erasing a restaurant for good. An owner deletes one from its settings (above), which hides it. Deleting a guest's account arrived first (above).
- Restaurant leads: the invitation email, its unsubscribe link (which will set `withdrawn_at`) and onboarding prefilled from a lead come with the email step (W2). The purge of leads who never sign up, 24 months after they submit the form, is not automated yet.

## Testing

- `supabase/tests/database/*.test.sql` are pgTAP tests, run by `supabase test db` (CI starts a local stack with every migration and `seed.sql` first). `helpers.psql` builds a small fictional world (two live restaurants, a draft one, owners, a manager, two guests, a stranger and two anonymous sessions) and helpers to act as each of them: `tests.authenticate_as(name)` for a signed-in account and `tests.authenticate_as_anonymous(name)` for an anonymous session (the JWT `is_anonymous` claim set to true).
- `010_privileges` checks RLS is on everywhere and what `anon`, `authenticated` and the service role can touch at all. `020_rls_visibility` counts what each person, an anonymous session included, can read in every table (null where the role has no access at all), and fails when a table or view in `public` is missing from its list. `030` to `060` try allowed and denied writes per area. `070_public_api` covers the public functions. `080_restaurant_leads` covers the lead tables and functions: who may call them, created and duplicate submissions, the rate limits, the checks (including the required terms and privacy notice versions, and the patterns for where a lead came from) and the keep-alive count. `090_app_sign_in_support` covers consent wordings, push tokens, `ensure_guest`, `update_consent` and merge tickets. `140_link_google_on_merge` covers `private.is_google_only`, merge tickets from Google-only accounts, when redeeming links Google (the email rules) and when it does not, and what moves. `100_app_scan_and_home` covers `resolve_qr_code` (normalizing, what it hides, scan counting), `get_my_restaurants` and the media bucket. `110_app_releases` covers who may read and add builds, the checks, and which build is the latest. `120_restaurant_page_theme` covers the page colors column, reading it through both functions, and that no client may write it. `130_welcome_claim` covers the legal versions and acceptances, `complete_sign_up` (who may call it, every check), `claim_welcome` (each result, one gift per number per restaurant across accounts, the copied rules, consents, the queued message, and that a refused claim writes nothing) and `get_my_rewards`. `150_place_order` covers who may place and read an order, the server's prices and snapshots, retries, payloads it refuses, a typed table, every issue code, the opening hours and section windows, free choices, the rate limit, kitchen tickets, and who may join which Realtime channel. `160_orders_screen` covers who may list and pair restaurants, each pairing answer (once, in time, anonymous only, from someone who still runs the restaurant), the board (its restaurant only, oldest first, today's done orders), every `set_order_status` answer and the device on its events, the Realtime topic, and signing out and revoking. `170_account_settings` covers the account email rule (who may write it, sign-up, a confirmed new email, Google added, moved, re-saved and disconnected), a confirmed new number, that the triggers never block Supabase Auth, `get_my_account`, `get_my_orders` (own orders, paging, the active filter, the limit) and `update_consent` refusing a restaurant's wording without its restaurant. `360_ordered_before` covers `get_my_ordered_before`: which orders count as a visit, a group's rounds and whose lines in them, another restaurant's and another guest's orders, the limit and the order of ties, and who may call it.
- `190_staff_redeem` covers PINs, every refusal of a code, the lockouts, visits, points and the Staff page's functions. `pnpm test:race` (`scripts/redeem-race.mjs`) redeems one code from eight connections at once, and types one guest's bill on two screens at once, which pgTAP's single connection cannot; CI runs it after pgTAP, and it refuses any database that is not on this machine. It also runs `scripts/group-race.mjs`: six guests adding dishes at once, sending while others add, one round sent four times, rounds served at once, and one guest joining two groups at once.
- `200_account_code` covers the account code (one per guest, who may read it), bills (the amount, the orders that come off, the same request twice, a second bill on a visit, a restaurant that gives no points), taking one back, who may read bills, the activity, and who may join a guest's points topic.
- `220_menu_chat` covers who may call the chat's functions, each limit, what is taken out of a question, when a conversation goes on, whose saved needs come back, answers kept once, and the upkeep.
- `230_order_alerts` covers who may ask for a guest's phones, which steps are told and to whom, that each is told once, and phones being turned off by tickets and receipts.
- `240_group_orders` covers who gets into a group and how, what someone outside it can learn, the shared order, the lock, sending, who reads a round and its notes, the parts to the cent, points for each guest, a bill for the whole table, who is told that a round is ready, and how a group ends.
- `270_menu_drafts` covers who may open, change and publish a menu, retries, that nothing reaches guests before it is published, that published dishes, sizes and options keep their ids, each refusal, and "sold out today".
- `330_faster_reads` fails when a table gets two policies for the same role and command, or a read policy that calls a helper once per row, and covers someone who is both a guest and a manager.
- `340_menu_in_one_go` holds the menu as it was put together before, dish by dish, and fails when `menu_sections_json()` gives anything else on a menu full of odd cases. A change to what a menu carries goes in both.
- `380_team_panel` tries every function of the team's panel as someone outside the team, without a code, as a viewer and with an old code, and fails when a new `team_*` function is not on its list. It covers trusted devices, sessions that ended, who may join, and that no list or log holds a person's details.
- `pnpm db:types` regenerates `packages/shared/src/db/database.types.ts`; CI fails when it is out of date. Without Docker, point `ABAR_TYPES_DB_URL` at a local Postgres that has every migration.
- `packages/shared/src/db/schema-sync.test.ts` fails when the shared constants (tag codes, badges, code alphabet, features, order transitions, enum lists, the order issue codes and rate limit) drift from the migrations.

## Demo data

`supabase/seed.sql` is fictional: five restaurants matching the canvas themes (Bella Casa with a full menu, Verde Kitchen, Harbour, Noir with dark page colors, and Petal), a demo owner (`owner@example.com`) and manager, staff with PINs (Maya 4827 and Leo 5093 at Bella Casa, 4827 for the one person at each other restaurant), tables and QR codes, offers and automations, three guests with rewards, points and consent history, and two of today's orders at Bella Casa. Phone numbers are in the 555-01xx fiction range.

## Reference

Generated from the migrations by `supabase/scripts/data-model-reference.sql`.

### Enums

| Enum                      | Values                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `app_platform`            | `android`, `ios`                                                                                               |
| `app_variant`             | `development`, `preview`, `production`                                                                         |
| `automation_kind`         | `welcome`, `expiry_reminder`, `birthday`, `winback`, `referral`, `rating_request`                              |
| `chat_outcome`            | `answered`, `ask_server`, `off_topic`, `refused`                                                               |
| `chat_role`               | `user`, `assistant`                                                                                            |
| `chat_topic`              | `general`, `dietary`, `recommendation`, `off_topic`                                                            |
| `consent_channel`         | `sms`, `push`, `email`                                                                                         |
| `consent_source`          | `web_claim`, `app_claim`, `web_settings`, `app_settings`, `app_push_primer`, `sms_stop`, `sms_start`, `admin`  |
| `import_status`           | `queued`, `processing`, `needs_review`, `done`, `failed`                                                       |
| `legal_acceptance_source` | `web_sign_up`, `app_sign_up`                                                                                   |
| `member_role`             | `owner`, `manager`                                                                                             |
| `menu_status`             | `draft`, `published`, `archived`                                                                               |
| `message_channel`         | `push`, `sms`                                                                                                  |
| `message_route`           | `push_then_sms`, `push_only`, `sms_only`                                                                       |
| `message_status`          | `scheduled`, `sending`, `sent`, `delivered`, `failed`, `suppressed`                                            |
| `offer_kind`              | `welcome`, `birthday`, `winback`, `referral`, `custom`                                                         |
| `order_channel`           | `web`, `app`                                                                                                   |
| `order_status`            | `new`, `accepted`, `preparing`, `ready`, `served`, `cancelled`                                                 |
| `ordering_mode`           | `abar_screen`, `abar_screen_printer`, `loyalty_only`                                                           |
| `points_reason`           | `visit`, `order`, `redeem`, `adjustment`, `referral`, `bill`                                                   |
| `pos_provider`            | `square`, `toast`, `clover`, `lightspeed`, `touchbistro`, `moneris`, `other`, `none`                           |
| `print_job_status`        | `queued`, `printing`, `done`, `failed`                                                                         |
| `printer_provider`        | `star_cloudprnt`, `epson_sdp`                                                                                  |
| `printer_status`          | `pending`, `online`, `offline`, `error`                                                                        |
| `push_platform`           | `ios`, `android`                                                                                               |
| `qr_kind`                 | `table`, `counter`, `flyer`                                                                                    |
| `redemption_result`       | `redeemed`, `not_found`, `expired`, `already_redeemed`, `void`, `not_valid_now`, `invalid_pin`, `rate_limited` |
| `referral_status`         | `pending`, `qualified`, `rewarded`, `void`                                                                     |
| `restaurant_status`       | `draft`, `live`, `paused`                                                                                      |
| `reward_status`           | `active`, `redeemed`, `expired`, `void`                                                                        |
| `suppression_reason`      | `no_consent`, `quiet_hours`, `frequency_cap`, `stopped`                                                        |
| `tag_kind`                | `allergen`, `diet`, `other`                                                                                    |
| `tag_source`              | `ai`, `owner`                                                                                                  |
| `tag_status`              | `contains`, `may_contain`, `free_of`, `ask_staff`                                                              |

### `app_releases`

Builds of the diner app, one row per build. Read through get_latest_app_release(); only server code adds rows.

| Column                | Type                     | Null | Default             |
| --------------------- | ------------------------ | ---- | ------------------- |
| `id`                  | uuid                     | no   | `gen_random_uuid()` |
| `variant`             | app_variant              | no   |                     |
| `platform`            | app_platform             | no   |                     |
| `version`             | text                     | no   |                     |
| `build_number`        | integer                  | no   |                     |
| `install_url`         | text                     | no   |                     |
| `min_supported_build` | integer                  | yes  |                     |
| `released_at`         | timestamp with time zone | no   | `clock_timestamp()` |

Indexes: `app_releases_build_key`, `app_releases_pkey`

Policies: none (no client access).

### `audit_log`

| Column            | Type                     | Null | Default             |
| ----------------- | ------------------------ | ---- | ------------------- |
| `id`              | uuid                     | no   | `gen_random_uuid()` |
| `seq`             | bigint                   | no   |                     |
| `restaurant_id`   | uuid                     | no   |                     |
| `actor_user_id`   | uuid                     | yes  |                     |
| `actor_staff_id`  | uuid                     | yes  |                     |
| `actor_device_id` | uuid                     | yes  |                     |
| `action`          | text                     | no   |                     |
| `target_table`    | text                     | yes  |                     |
| `target_id`       | uuid                     | yes  |                     |
| `details`         | jsonb                    | no   | `'{}'::jsonb`       |
| `created_at`      | timestamp with time zone | no   | `clock_timestamp()` |

Indexes: `audit_log_pkey`, `audit_log_restaurant_idx`, `audit_log_seq_key`

Triggers: `audit_log_append_only`

Policies:

- members read their restaurant's audit log (SELECT, authenticated)

### `automations`

| Column          | Type                     | Null | Default             |
| --------------- | ------------------------ | ---- | ------------------- |
| `id`            | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_id` | uuid                     | no   |                     |
| `kind`          | automation_kind          | no   |                     |
| `enabled`       | boolean                  | no   | `false`             |
| `config`        | jsonb                    | no   | `'{}'::jsonb`       |
| `created_at`    | timestamp with time zone | no   | `now()`             |
| `updated_at`    | timestamp with time zone | no   | `now()`             |

Indexes: `automations_id_restaurant_id_key`, `automations_pkey`, `automations_restaurant_id_kind_key`

Triggers: `automations_set_updated_at`

Policies:

- members read automations (SELECT, authenticated)

### `availability_windows`

| Column          | Type                     | Null | Default             |
| --------------- | ------------------------ | ---- | ------------------- |
| `id`            | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_id` | uuid                     | no   |                     |
| `name`          | text                     | no   |                     |
| `days`          | smallint[]               | no   |                     |
| `start_time`    | time without time zone   | no   |                     |
| `end_time`      | time without time zone   | no   |                     |
| `created_at`    | timestamp with time zone | no   | `now()`             |
| `updated_at`    | timestamp with time zone | no   | `now()`             |

Indexes: `availability_windows_id_restaurant_id_key`, `availability_windows_pkey`, `availability_windows_restaurant_idx`

Triggers: `availability_windows_set_updated_at`

Policies:

- members add availability windows (INSERT, authenticated)
- members read availability windows (SELECT, authenticated)
- members update availability windows (UPDATE, authenticated)

### `bills`

Bills that earned a guest points at the counter, typed by staff after scanning the guest's account code.

| Column               | Type                     | Null | Default             |
| -------------------- | ------------------------ | ---- | ------------------- |
| `id`                 | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_id`      | uuid                     | no   |                     |
| `guest_id`           | uuid                     | yes  |                     |
| `staff_id`           | uuid                     | yes  |                     |
| `device_id`          | uuid                     | yes  |                     |
| `request_id`         | uuid                     | no   |                     |
| `amount_cents`       | integer                  | no   |                     |
| `order_cents`        | integer                  | no   | `0`                 |
| `currency`           | text                     | no   |                     |
| `points`             | integer                  | no   |                     |
| `created_at`         | timestamp with time zone | no   | `now()`             |
| `undone_at`          | timestamp with time zone | yes  |                     |
| `undone_by_staff_id` | uuid                     | yes  |                     |

Indexes: `bills_device_idx`, `bills_guest_idx`, `bills_id_restaurant_id_key`, `bills_pkey`, `bills_restaurant_id_request_id_key`, `bills_restaurant_idx`, `bills_staff_idx`, `bills_undone_by_staff_idx`

Triggers: `bills_earn_gift`, `bills_hold_orders`, `bills_take_gift_back`

Policies:

- guests and members read bills (SELECT, authenticated)

### `chat_messages`

| Column               | Type                     | Null | Default             |
| -------------------- | ------------------------ | ---- | ------------------- |
| `id`                 | uuid                     | no   | `gen_random_uuid()` |
| `session_id`         | uuid                     | no   |                     |
| `role`               | chat_role                | no   |                     |
| `content`            | text                     | no   |                     |
| `item_ids`           | uuid[]                   | no   | `'{}'::uuid[]`      |
| `topic`              | chat_topic               | yes  |                     |
| `model`              | text                     | yes  |                     |
| `input_tokens`       | integer                  | yes  |                     |
| `output_tokens`      | integer                  | yes  |                     |
| `created_at`         | timestamp with time zone | no   | `clock_timestamp()` |
| `answer_to`          | uuid                     | yes  |                     |
| `outcome`            | chat_outcome             | yes  |                     |
| `stopped_by`         | text                     | yes  |                     |
| `cache_read_tokens`  | integer                  | yes  |                     |
| `cache_write_tokens` | integer                  | yes  |                     |
| `duration_ms`        | integer                  | yes  |                     |

Indexes: `chat_messages_answer_to_key`, `chat_messages_created_idx`, `chat_messages_pkey`, `chat_messages_session_idx`

Policies: none (no client access).

### `chat_sessions`

| Column            | Type                     | Null | Default             |
| ----------------- | ------------------------ | ---- | ------------------- |
| `id`              | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_id`   | uuid                     | no   |                     |
| `guest_id`        | uuid                     | yes  |                     |
| `user_id`         | uuid                     | yes  |                     |
| `message_count`   | integer                  | no   | `0`                 |
| `last_message_at` | timestamp with time zone | yes  |                     |
| `created_at`      | timestamp with time zone | no   | `now()`             |
| `updated_at`      | timestamp with time zone | no   | `now()`             |

Indexes: `chat_sessions_created_idx`, `chat_sessions_guest_idx`, `chat_sessions_pkey`, `chat_sessions_restaurant_idx`, `chat_sessions_user_idx`

Triggers: `chat_sessions_set_updated_at`

Policies: none (no client access).

### `consent_wordings`

Every consent statement ever shown, by version. Immutable; new versions come only from migrations. update_consent() records the version and this hash.

| Column        | Type                     | Null | Default |
| ------------- | ------------------------ | ---- | ------- |
| `version`     | text                     | no   |         |
| `channel`     | consent_channel          | no   |         |
| `locale`      | text                     | no   |         |
| `body`        | text                     | no   |         |
| `body_sha256` | text                     | no   |         |
| `created_at`  | timestamp with time zone | no   | `now()` |

Indexes: `consent_wordings_pkey`

Triggers: `consent_wordings_append_only`

Policies: none (no client access).

### `consents`

Append-only consent history. The current state is the latest row per guest, restaurant and channel (current_consents).

| Column              | Type                     | Null | Default             |
| ------------------- | ------------------------ | ---- | ------------------- |
| `id`                | uuid                     | no   | `gen_random_uuid()` |
| `seq`               | bigint                   | no   |                     |
| `guest_id`          | uuid                     | no   |                     |
| `restaurant_id`     | uuid                     | yes  |                     |
| `channel`           | consent_channel          | no   |                     |
| `granted`           | boolean                  | no   |                     |
| `wording_version`   | text                     | no   |                     |
| `wording_text_hash` | text                     | no   |                     |
| `source`            | consent_source           | no   |                     |
| `ip`                | inet                     | yes  |                     |
| `user_agent`        | text                     | yes  |                     |
| `created_at`        | timestamp with time zone | no   | `clock_timestamp()` |

Indexes: `consents_lookup_idx`, `consents_pkey`, `consents_restaurant_idx`, `consents_seq_key`

Triggers: `consents_append_only`

Policies:

- guests read their own consents (SELECT, authenticated)

### `current_consents` (view)

Latest consent per guest, restaurant and channel. Row level security of consents applies.

| Column            | Type                     | Null | Default |
| ----------------- | ------------------------ | ---- | ------- |
| `guest_id`        | uuid                     | yes  |         |
| `restaurant_id`   | uuid                     | yes  |         |
| `channel`         | consent_channel          | yes  |         |
| `granted`         | boolean                  | yes  |         |
| `wording_version` | text                     | yes  |         |
| `source`          | consent_source           | yes  |         |
| `created_at`      | timestamp with time zone | yes  |         |

### `devices`

| Column              | Type                     | Null | Default             |
| ------------------- | ------------------------ | ---- | ------------------- |
| `id`                | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_id`     | uuid                     | no   |                     |
| `label`             | text                     | no   |                     |
| `device_token_hash` | text                     | yes  |                     |
| `created_by`        | uuid                     | yes  |                     |
| `last_seen_at`      | timestamp with time zone | yes  |                     |
| `revoked_at`        | timestamp with time zone | yes  |                     |
| `created_at`        | timestamp with time zone | no   | `now()`             |
| `updated_at`        | timestamp with time zone | no   | `now()`             |
| `auth_user_id`      | uuid                     | yes  |                     |

Indexes: `devices_auth_user_id_key`, `devices_created_by_idx`, `devices_device_token_hash_key`, `devices_id_restaurant_id_key`, `devices_pkey`, `devices_restaurant_idx`

Triggers: `devices_set_updated_at`

Policies:

- members read devices (SELECT, authenticated)

### `dining_tables`

| Column          | Type                     | Null | Default             |
| --------------- | ------------------------ | ---- | ------------------- |
| `id`            | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_id` | uuid                     | no   |                     |
| `label`         | text                     | no   |                     |
| `position`      | integer                  | no   | `0`                 |
| `active`        | boolean                  | no   | `true`              |
| `created_at`    | timestamp with time zone | no   | `now()`             |
| `updated_at`    | timestamp with time zone | no   | `now()`             |

Indexes: `dining_tables_id_restaurant_id_key`, `dining_tables_pkey`, `dining_tables_restaurant_id_label_key`

Triggers: `dining_tables_set_updated_at`

Policies:

- members read tables (SELECT, authenticated)

### `guest_restaurants`

| Column           | Type                     | Null | Default             |
| ---------------- | ------------------------ | ---- | ------------------- |
| `id`             | uuid                     | no   | `gen_random_uuid()` |
| `guest_id`       | uuid                     | no   |                     |
| `restaurant_id`  | uuid                     | no   |                     |
| `first_seen_at`  | timestamp with time zone | no   | `now()`             |
| `last_visit_at`  | timestamp with time zone | yes  |                     |
| `visit_count`    | integer                  | no   | `0`                 |
| `points_balance` | integer                  | no   | `0`                 |
| `source_qr_code` | text                     | yes  |                     |
| `created_at`     | timestamp with time zone | no   | `now()`             |
| `updated_at`     | timestamp with time zone | no   | `now()`             |

Indexes: `guest_restaurants_first_seen_idx`, `guest_restaurants_guest_id_restaurant_id_key`, `guest_restaurants_pkey`, `guest_restaurants_restaurant_idx`, `guest_restaurants_source_qr_code_idx`

Triggers: `guest_restaurants_set_updated_at`

Policies:

- guests and members read guest restaurants (SELECT, authenticated)

### `guests`

| Column               | Type                     | Null | Default             |
| -------------------- | ------------------------ | ---- | ------------------- |
| `id`                 | uuid                     | no   | `gen_random_uuid()` |
| `user_id`            | uuid                     | no   |                     |
| `first_name`         | text                     | no   |                     |
| `phone_e164`         | text                     | no   |                     |
| `birthday_month`     | smallint                 | yes  |                     |
| `birthday_day`       | smallint                 | yes  |                     |
| `birthday_year`      | smallint                 | yes  |                     |
| `email`              | text                     | yes  |                     |
| `dietary_prefs`      | text[]                   | no   | `'{}'::text[]`      |
| `locale`             | text                     | no   | `'en'::text`        |
| `created_at`         | timestamp with time zone | no   | `now()`             |
| `updated_at`         | timestamp with time zone | no   | `now()`             |
| `email_confirmed_at` | timestamp with time zone | yes  |                     |

Indexes: `guests_phone_idx`, `guests_pkey`, `guests_user_id_key`

Triggers: `guests_email_gives_gifts`, `guests_email_rule`, `guests_set_updated_at`

Policies:

- guests read their own profile (SELECT, authenticated)
- guests update their own profile (UPDATE, authenticated)

### `item_modifier_groups`

| Column          | Type                     | Null | Default |
| --------------- | ------------------------ | ---- | ------- |
| `item_id`       | uuid                     | no   |         |
| `group_id`      | uuid                     | no   |         |
| `restaurant_id` | uuid                     | no   |         |
| `position`      | integer                  | no   | `0`     |
| `created_at`    | timestamp with time zone | no   | `now()` |

Indexes: `item_modifier_groups_group_idx`, `item_modifier_groups_pkey`, `item_modifier_groups_restaurant_idx`

Triggers: `item_modifier_groups_guard_live_menu`

Policies:

- members read item modifier groups (SELECT, authenticated)

### `item_tags`

| Column          | Type                     | Null | Default |
| --------------- | ------------------------ | ---- | ------- |
| `item_id`       | uuid                     | no   |         |
| `tag_code`      | text                     | no   |         |
| `restaurant_id` | uuid                     | no   |         |
| `status`        | tag_status               | no   |         |
| `source`        | tag_source               | no   |         |
| `confirmed_by`  | uuid                     | yes  |         |
| `confirmed_at`  | timestamp with time zone | yes  |         |
| `created_at`    | timestamp with time zone | no   | `now()` |
| `updated_at`    | timestamp with time zone | no   | `now()` |

Indexes: `item_tags_confirmed_by_idx`, `item_tags_pkey`, `item_tags_restaurant_idx`, `item_tags_tag_idx`

Triggers: `item_tags_guard_live_menu`, `item_tags_set_updated_at`, `item_tags_stamp_confirmation`

Policies:

- members read item tags (SELECT, authenticated)

### `item_variants`

| Column          | Type                     | Null | Default             |
| --------------- | ------------------------ | ---- | ------------------- |
| `id`            | uuid                     | no   | `gen_random_uuid()` |
| `item_id`       | uuid                     | no   |                     |
| `restaurant_id` | uuid                     | no   |                     |
| `name`          | text                     | no   |                     |
| `price_cents`   | integer                  | no   |                     |
| `position`      | integer                  | no   | `0`                 |
| `is_default`    | boolean                  | no   | `false`             |
| `created_at`    | timestamp with time zone | no   | `now()`             |
| `updated_at`    | timestamp with time zone | no   | `now()`             |
| `origin_id`     | uuid                     | yes  |                     |

Indexes: `item_variants_item_idx`, `item_variants_one_default`, `item_variants_origin_idx`, `item_variants_pkey`, `item_variants_restaurant_idx`

Triggers: `item_variants_guard_live_menu`, `item_variants_one_default_check`, `item_variants_set_updated_at`

Policies:

- members read item variants (SELECT, authenticated)

### `lead_submission_attempts`

Rate limit for the lead form: one row per accepted attempt, kept two days. No client access.

| Column       | Type                     | Null | Default             |
| ------------ | ------------------------ | ---- | ------------------- |
| `id`         | bigint                   | no   |                     |
| `ip_hmac`    | text                     | no   |                     |
| `created_at` | timestamp with time zone | no   | `clock_timestamp()` |

Indexes: `lead_submission_attempts_ip_idx`, `lead_submission_attempts_pkey`

Policies: none (no client access).

### `legal_acceptances`

Append-only record of each time a guest accepted the terms of use and the privacy notice, with the versions shown. Written only by complete_sign_up().

| Column            | Type                     | Null | Default             |
| ----------------- | ------------------------ | ---- | ------------------- |
| `id`              | uuid                     | no   | `gen_random_uuid()` |
| `seq`             | bigint                   | no   |                     |
| `guest_id`        | uuid                     | no   |                     |
| `terms_version`   | text                     | no   |                     |
| `privacy_version` | text                     | no   |                     |
| `source`          | legal_acceptance_source  | no   |                     |
| `created_at`      | timestamp with time zone | no   | `clock_timestamp()` |

Indexes: `legal_acceptances_guest_idx`, `legal_acceptances_pkey`, `legal_acceptances_seq_key`

Triggers: `legal_acceptances_append_only`, `legal_acceptances_give_gifts`

Policies:

- guests read their own legal acceptances (SELECT, authenticated)

### `legal_versions`

Every published version of the terms of use and the privacy notice, with the SHA-256 of its text (LEGAL_TEXT_SHA256 in packages/shared). Immutable; new versions come only from migrations.

| Column        | Type                     | Null | Default |
| ------------- | ------------------------ | ---- | ------- |
| `version`     | text                     | no   |         |
| `document`    | text                     | no   |         |
| `text_sha256` | text                     | no   |         |
| `created_at`  | timestamp with time zone | no   | `now()` |

Indexes: `legal_versions_pkey`

Triggers: `legal_versions_append_only`

Policies: none (no client access).

### `menu_import_parts`

What was asked of Claude while reading a menu, and what it answered. Server only.

| Column               | Type                     | Null | Default           |
| -------------------- | ------------------------ | ---- | ----------------- |
| `import_id`          | uuid                     | no   |                   |
| `restaurant_id`      | uuid                     | no   |                   |
| `file_group`         | smallint                 | no   |                   |
| `kind`               | text                     | no   |                   |
| `position`           | smallint                 | no   |                   |
| `sections`           | text[]                   | no   | `'{}'::text[]`    |
| `task`               | jsonb                    | no   | `'{}'::jsonb`     |
| `status`             | text                     | no   | `'waiting'::text` |
| `attempts`           | smallint                 | no   | `0`               |
| `answer`             | jsonb                    | yes  |                   |
| `error`              | text                     | yes  |                   |
| `model`              | text                     | yes  |                   |
| `input_tokens`       | integer                  | no   | `0`               |
| `cache_read_tokens`  | integer                  | no   | `0`               |
| `cache_write_tokens` | integer                  | no   | `0`               |
| `output_tokens`      | integer                  | no   | `0`               |
| `created_at`         | timestamp with time zone | no   | `now()`           |
| `updated_at`         | timestamp with time zone | no   | `now()`           |

Indexes: `menu_import_parts_pkey`, `menu_import_parts_restaurant_idx`

Triggers: `menu_import_parts_set_updated_at`

Policies: none (no client access).

### `menu_imports`

| Column             | Type                     | Null | Default                   |
| ------------------ | ------------------------ | ---- | ------------------------- |
| `id`               | uuid                     | no   | `gen_random_uuid()`       |
| `restaurant_id`    | uuid                     | no   |                           |
| `files`            | text[]                   | no   |                           |
| `status`           | import_status            | no   | `'queued'::import_status` |
| `model`            | text                     | yes  |                           |
| `result`           | jsonb                    | yes  |                           |
| `error`            | text                     | yes  |                           |
| `cost_cents`       | integer                  | yes  |                           |
| `duration_ms`      | integer                  | yes  |                           |
| `created_by`       | uuid                     | yes  |                           |
| `created_at`       | timestamp with time zone | no   | `now()`                   |
| `updated_at`       | timestamp with time zone | no   | `now()`                   |
| `file_names`       | text[]                   | no   | `'{}'::text[]`            |
| `notes`            | text[]                   | no   | `'{}'::text[]`            |
| `input_tokens`     | integer                  | yes  |                           |
| `output_tokens`    | integer                  | yes  |                           |
| `lease_until`      | timestamp with time zone | yes  |                           |
| `runs`             | integer                  | no   | `0`                       |
| `retries`          | integer                  | no   | `0`                       |
| `finished_at`      | timestamp with time zone | yes  |                           |
| `files_deleted_at` | timestamp with time zone | yes  |                           |

Indexes: `menu_imports_created_by_idx`, `menu_imports_created_idx`, `menu_imports_id_restaurant_key`, `menu_imports_pkey`, `menu_imports_restaurant_idx`

Triggers: `menu_imports_set_updated_at`

Policies:

- members read menu imports (SELECT, authenticated)

### `menu_items`

| Column             | Type                     | Null | Default             |
| ------------------ | ------------------------ | ---- | ------------------- |
| `id`               | uuid                     | no   | `gen_random_uuid()` |
| `section_id`       | uuid                     | no   |                     |
| `restaurant_id`    | uuid                     | no   |                     |
| `name`             | text                     | no   |                     |
| `description`      | text                     | yes  |                     |
| `base_price_cents` | integer                  | yes  |                     |
| `photo_path`       | text                     | yes  |                     |
| `position`         | integer                  | no   | `0`                 |
| `is_available`     | boolean                  | no   | `true`              |
| `sold_out_until`   | timestamp with time zone | yes  |                     |
| `badges`           | text[]                   | no   | `'{}'::text[]`      |
| `extras`           | jsonb                    | no   | `'{}'::jsonb`       |
| `ai_confidence`    | numeric(3,2)             | yes  |                     |
| `needs_review`     | boolean                  | no   | `false`             |
| `external_ref`     | text                     | yes  |                     |
| `created_at`       | timestamp with time zone | no   | `now()`             |
| `updated_at`       | timestamp with time zone | no   | `now()`             |
| `origin_id`        | uuid                     | yes  |                     |
| `review_reasons`   | text[]                   | no   | `'{}'::text[]`      |

Indexes: `menu_items_id_restaurant_id_key`, `menu_items_origin_idx`, `menu_items_pkey`, `menu_items_restaurant_idx`, `menu_items_section_idx`

Triggers: `menu_items_guard_live_menu`, `menu_items_set_updated_at`

Policies:

- members delete menu items (DELETE, authenticated)
- members read menu items (SELECT, authenticated)
- members update menu items (UPDATE, authenticated)

### `menu_sections`

| Column            | Type                     | Null | Default             |
| ----------------- | ------------------------ | ---- | ------------------- |
| `id`              | uuid                     | no   | `gen_random_uuid()` |
| `menu_id`         | uuid                     | no   |                     |
| `restaurant_id`   | uuid                     | no   |                     |
| `name`            | text                     | no   |                     |
| `description`     | text                     | yes  |                     |
| `position`        | integer                  | no   | `0`                 |
| `availability_id` | uuid                     | yes  |                     |
| `created_at`      | timestamp with time zone | no   | `now()`             |
| `updated_at`      | timestamp with time zone | no   | `now()`             |
| `origin_id`       | uuid                     | yes  |                     |

Indexes: `menu_sections_availability_idx`, `menu_sections_id_restaurant_id_key`, `menu_sections_menu_idx`, `menu_sections_origin_idx`, `menu_sections_pkey`, `menu_sections_restaurant_idx`

Triggers: `menu_sections_guard_live_menu`, `menu_sections_set_updated_at`

Policies:

- members delete menu sections (DELETE, authenticated)
- members read menu sections (SELECT, authenticated)

### `menus`

| Column             | Type                     | Null | Default                |
| ------------------ | ------------------------ | ---- | ---------------------- |
| `id`               | uuid                     | no   | `gen_random_uuid()`    |
| `restaurant_id`    | uuid                     | no   |                        |
| `name`             | text                     | no   |                        |
| `status`           | menu_status              | no   | `'draft'::menu_status` |
| `version`          | integer                  | no   | `1`                    |
| `published_at`     | timestamp with time zone | yes  |                        |
| `published_by`     | uuid                     | yes  |                        |
| `source_import_id` | uuid                     | yes  |                        |
| `position`         | integer                  | no   | `0`                    |
| `created_at`       | timestamp with time zone | no   | `now()`                |
| `updated_at`       | timestamp with time zone | no   | `now()`                |
| `draft_of`         | uuid                     | yes  |                        |

Indexes: `menus_id_restaurant_id_key`, `menus_one_draft_per_live_menu`, `menus_one_draft_per_name`, `menus_one_published_per_name`, `menus_pkey`, `menus_published_by_idx`, `menus_source_import_idx`

Triggers: `menus_set_updated_at`

Policies:

- members delete draft menus (DELETE, authenticated)
- members edit draft menus (UPDATE, authenticated)
- members read menus (SELECT, authenticated)

### `merge_tickets`

Single-use tickets that move an anonymous session's orders, push tokens and chat sessions to the account it signs in to. Written only by create_merge_ticket() and redeem_merge_ticket(); no client access.

| Column         | Type                     | Null | Default |
| -------------- | ------------------------ | ---- | ------- |
| `token_hash`   | text                     | no   |         |
| `from_user_id` | uuid                     | no   |         |
| `created_at`   | timestamp with time zone | no   | `now()` |
| `expires_at`   | timestamp with time zone | no   |         |
| `redeemed_at`  | timestamp with time zone | yes  |         |
| `redeemed_by`  | uuid                     | yes  |         |

Indexes: `merge_tickets_from_user_idx`, `merge_tickets_pkey`, `merge_tickets_redeemed_by_idx`

Policies: none (no client access).

### `messages`

| Column                | Type                     | Null | Default                          |
| --------------------- | ------------------------ | ---- | -------------------------------- |
| `id`                  | uuid                     | no   | `gen_random_uuid()`              |
| `guest_id`            | uuid                     | no   |                                  |
| `restaurant_id`       | uuid                     | no   |                                  |
| `automation_id`       | uuid                     | yes  |                                  |
| `channel_planned`     | message_route            | no   | `'push_then_sms'::message_route` |
| `channel_used`        | message_channel          | yes  |                                  |
| `template_key`        | text                     | no   |                                  |
| `payload`             | jsonb                    | no   | `'{}'::jsonb`                    |
| `status`              | message_status           | no   | `'scheduled'::message_status`    |
| `suppression_reason`  | suppression_reason       | yes  |                                  |
| `provider_message_id` | text                     | yes  |                                  |
| `scheduled_for`       | timestamp with time zone | no   | `now()`                          |
| `sent_at`             | timestamp with time zone | yes  |                                  |
| `error`               | text                     | yes  |                                  |
| `dedupe_key`          | text                     | no   |                                  |
| `created_at`          | timestamp with time zone | no   | `now()`                          |
| `updated_at`          | timestamp with time zone | no   | `now()`                          |

Indexes: `messages_automation_idx`, `messages_dedupe_key_key`, `messages_due_idx`, `messages_guest_idx`, `messages_pkey`, `messages_restaurant_idx`

Triggers: `messages_set_updated_at`

Policies:

- members read their restaurant's messages (SELECT, authenticated)

### `modifier_groups`

| Column          | Type                     | Null | Default             |
| --------------- | ------------------------ | ---- | ------------------- |
| `id`            | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_id` | uuid                     | no   |                     |
| `name`          | text                     | no   |                     |
| `min_select`    | integer                  | no   | `0`                 |
| `max_select`    | integer                  | yes  |                     |
| `free_quantity` | integer                  | no   | `0`                 |
| `position`      | integer                  | no   | `0`                 |
| `created_at`    | timestamp with time zone | no   | `now()`             |
| `updated_at`    | timestamp with time zone | no   | `now()`             |
| `origin_id`     | uuid                     | yes  |                     |
| `draft_menu_id` | uuid                     | yes  |                     |

Indexes: `modifier_groups_draft_idx`, `modifier_groups_id_restaurant_id_key`, `modifier_groups_origin_idx`, `modifier_groups_pkey`, `modifier_groups_restaurant_idx`

Triggers: `modifier_groups_set_updated_at`

Policies:

- members read modifier groups (SELECT, authenticated)

### `modifier_options`

| Column              | Type                     | Null | Default             |
| ------------------- | ------------------------ | ---- | ------------------- |
| `id`                | uuid                     | no   | `gen_random_uuid()` |
| `group_id`          | uuid                     | no   |                     |
| `restaurant_id`     | uuid                     | no   |                     |
| `name`              | text                     | no   |                     |
| `price_delta_cents` | integer                  | no   | `0`                 |
| `is_default`        | boolean                  | no   | `false`             |
| `is_available`      | boolean                  | no   | `true`              |
| `position`          | integer                  | no   | `0`                 |
| `external_ref`      | text                     | yes  |                     |
| `created_at`        | timestamp with time zone | no   | `now()`             |
| `updated_at`        | timestamp with time zone | no   | `now()`             |
| `origin_id`         | uuid                     | yes  |                     |

Indexes: `modifier_options_group_idx`, `modifier_options_origin_idx`, `modifier_options_pkey`, `modifier_options_restaurant_idx`

Triggers: `modifier_options_set_updated_at`

Policies:

- members read modifier options (SELECT, authenticated)

### `offers`

| Column               | Type                     | Null | Default             |
| -------------------- | ------------------------ | ---- | ------------------- |
| `id`                 | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_id`      | uuid                     | no   |                     |
| `kind`               | offer_kind               | no   |                     |
| `title`              | text                     | no   |                     |
| `reward_description` | text                     | no   |                     |
| `reward_item_id`     | uuid                     | yes  |                     |
| `min_spend_cents`    | integer                  | yes  |                     |
| `dine_in_only`       | boolean                  | no   | `false`             |
| `valid_days`         | smallint[]               | yes  |                     |
| `valid_start_time`   | time without time zone   | yes  |                     |
| `valid_end_time`     | time without time zone   | yes  |                     |
| `expiry_days`        | integer                  | no   | `14`                |
| `per_guest_limit`    | integer                  | no   | `1`                 |
| `active`             | boolean                  | no   | `true`              |
| `starts_at`          | timestamp with time zone | yes  |                     |
| `ends_at`            | timestamp with time zone | yes  |                     |
| `created_at`         | timestamp with time zone | no   | `now()`             |
| `updated_at`         | timestamp with time zone | no   | `now()`             |
| `points_price`       | integer                  | yes  |                     |

Indexes: `offers_id_restaurant_id_key`, `offers_one_active_birthday`, `offers_one_active_welcome`, `offers_one_active_winback`, `offers_pkey`, `offers_points_idx`, `offers_restaurant_idx`, `offers_reward_item_idx`

Triggers: `offers_audit`, `offers_set_updated_at`

Policies:

- members read offers (SELECT, authenticated)

### `order_events`

| Column            | Type                     | Null | Default             |
| ----------------- | ------------------------ | ---- | ------------------- |
| `id`              | uuid                     | no   | `gen_random_uuid()` |
| `seq`             | bigint                   | no   |                     |
| `order_id`        | uuid                     | no   |                     |
| `restaurant_id`   | uuid                     | no   |                     |
| `status`          | order_status             | no   |                     |
| `actor_user_id`   | uuid                     | yes  |                     |
| `actor_staff_id`  | uuid                     | yes  |                     |
| `actor_device_id` | uuid                     | yes  |                     |
| `note`            | text                     | yes  |                     |
| `created_at`      | timestamp with time zone | no   | `clock_timestamp()` |

Indexes: `order_events_order_idx`, `order_events_pkey`, `order_events_restaurant_idx`, `order_events_seq_key`

Triggers: `order_events_append_only`

Policies:

- diners and members read order history (SELECT, authenticated)

### `order_items`

| Column               | Type                     | Null | Default             |
| -------------------- | ------------------------ | ---- | ------------------- |
| `id`                 | uuid                     | no   | `gen_random_uuid()` |
| `order_id`           | uuid                     | no   |                     |
| `restaurant_id`      | uuid                     | no   |                     |
| `item_id`            | uuid                     | yes  |                     |
| `name_snapshot`      | text                     | no   |                     |
| `variant_snapshot`   | jsonb                    | yes  |                     |
| `modifiers_snapshot` | jsonb                    | no   | `'[]'::jsonb`       |
| `quantity`           | integer                  | no   |                     |
| `unit_price_cents`   | integer                  | no   |                     |
| `line_total_cents`   | integer                  | no   |                     |
| `notes`              | text                     | yes  |                     |
| `position`           | integer                  | no   | `0`                 |
| `created_at`         | timestamp with time zone | no   | `now()`             |
| `group_member_id`    | uuid                     | yes  |                     |
| `for_everyone`       | boolean                  | no   | `false`             |

Indexes: `order_items_group_member_idx`, `order_items_item_idx`, `order_items_order_idx`, `order_items_pkey`, `order_items_restaurant_idx`

Policies:

- diners and members read order items (SELECT, authenticated)

### `orders`

| Column            | Type                     | Null | Default               |
| ----------------- | ------------------------ | ---- | --------------------- |
| `id`              | uuid                     | no   | `gen_random_uuid()`   |
| `restaurant_id`   | uuid                     | no   |                       |
| `guest_id`        | uuid                     | yes  |                       |
| `user_id`         | uuid                     | yes  |                       |
| `table_id`        | uuid                     | yes  |                       |
| `table_label`     | text                     | yes  |                       |
| `daily_number`    | integer                  | no   | `0`                   |
| `local_date`      | date                     | no   | `'1970-01-01'::date`  |
| `status`          | order_status             | no   | `'new'::order_status` |
| `channel`         | order_channel            | no   |                       |
| `notes`           | text                     | yes  |                       |
| `subtotal_cents`  | integer                  | no   |                       |
| `currency`        | text                     | no   |                       |
| `idempotency_key` | text                     | no   |                       |
| `external_ref`    | text                     | yes  |                       |
| `cancel_reason`   | text                     | yes  |                       |
| `created_at`      | timestamp with time zone | no   | `now()`               |
| `updated_at`      | timestamp with time zone | no   | `now()`               |
| `group_id`        | uuid                     | yes  |                       |
| `group_round`     | smallint                 | yes  |                       |

Indexes: `orders_group_idx`, `orders_guest_idx`, `orders_id_restaurant_id_key`, `orders_on_board_idx`, `orders_pkey`, `orders_restaurant_active_idx`, `orders_restaurant_id_local_date_daily_number_key`, `orders_table_idx`, `orders_user_id_idempotency_key_key`, `orders_user_idx`

Triggers: `orders_assign_daily_number`, `orders_broadcast`, `orders_check_change`, `orders_count_visit`, `orders_earn_gift`, `orders_got_guest`, `orders_record_event`, `orders_set_updated_at`, `orders_take_gift_back`, `orders_touch_group`

Policies:

- diners and members read orders (SELECT, authenticated)

### `points_ledger`

| Column          | Type                     | Null | Default             |
| --------------- | ------------------------ | ---- | ------------------- |
| `id`            | uuid                     | no   | `gen_random_uuid()` |
| `seq`           | bigint                   | no   |                     |
| `guest_id`      | uuid                     | no   |                     |
| `restaurant_id` | uuid                     | no   |                     |
| `delta`         | integer                  | no   |                     |
| `reason`        | points_reason            | no   |                     |
| `order_id`      | uuid                     | yes  |                     |
| `created_by`    | uuid                     | yes  |                     |
| `created_at`    | timestamp with time zone | no   | `clock_timestamp()` |
| `bill_id`       | uuid                     | yes  |                     |
| `reward_id`     | uuid                     | yes  |                     |

Indexes: `points_ledger_bill_once`, `points_ledger_guest_idx`, `points_ledger_order_earns_once`, `points_ledger_order_idx`, `points_ledger_pkey`, `points_ledger_restaurant_idx`, `points_ledger_reward_once`, `points_ledger_seq_key`

Triggers: `points_ledger_append_only`, `points_ledger_apply`, `points_ledger_broadcast`

Policies:

- guests and members read points (SELECT, authenticated)

### `print_jobs`

| Column          | Type                     | Null | Default                      |
| --------------- | ------------------------ | ---- | ---------------------------- |
| `id`            | uuid                     | no   | `gen_random_uuid()`          |
| `printer_id`    | uuid                     | no   |                              |
| `order_id`      | uuid                     | no   |                              |
| `restaurant_id` | uuid                     | no   |                              |
| `status`        | print_job_status         | no   | `'queued'::print_job_status` |
| `attempts`      | integer                  | no   | `0`                          |
| `last_error`    | text                     | yes  |                              |
| `created_at`    | timestamp with time zone | no   | `now()`                      |
| `updated_at`    | timestamp with time zone | no   | `now()`                      |

Indexes: `print_jobs_order_idx`, `print_jobs_pkey`, `print_jobs_queue_idx`, `print_jobs_restaurant_idx`

Triggers: `print_jobs_set_updated_at`

Policies:

- members read print jobs (SELECT, authenticated)

### `printers`

| Column             | Type                     | Null | Default                     |
| ------------------ | ------------------------ | ---- | --------------------------- |
| `id`               | uuid                     | no   | `gen_random_uuid()`         |
| `restaurant_id`    | uuid                     | no   |                             |
| `provider`         | printer_provider         | no   |                             |
| `label`            | text                     | no   | `'Kitchen'::text`           |
| `device_mac`       | text                     | yes  |                             |
| `serial`           | text                     | yes  |                             |
| `poll_secret_hash` | text                     | yes  |                             |
| `last_poll_at`     | timestamp with time zone | yes  |                             |
| `status`           | printer_status           | no   | `'pending'::printer_status` |
| `created_at`       | timestamp with time zone | no   | `now()`                     |
| `updated_at`       | timestamp with time zone | no   | `now()`                     |

Indexes: `printers_id_restaurant_id_key`, `printers_pkey`, `printers_restaurant_idx`

Triggers: `printers_set_updated_at`

Policies:

- members read printers (SELECT, authenticated)

### `push_tokens`

| Column            | Type                     | Null | Default             |
| ----------------- | ------------------------ | ---- | ------------------- |
| `id`              | uuid                     | no   | `gen_random_uuid()` |
| `user_id`         | uuid                     | no   |                     |
| `expo_push_token` | text                     | no   |                     |
| `platform`        | push_platform            | no   |                     |
| `app_version`     | text                     | yes  |                     |
| `last_seen_at`    | timestamp with time zone | no   | `now()`             |
| `disabled_at`     | timestamp with time zone | yes  |                     |
| `created_at`      | timestamp with time zone | no   | `now()`             |
| `updated_at`      | timestamp with time zone | no   | `now()`             |

Indexes: `push_tokens_expo_push_token_key`, `push_tokens_pkey`, `push_tokens_user_idx`

Triggers: `push_tokens_set_updated_at`

Policies:

- users read their own push tokens (SELECT, authenticated)
- users remove their own push tokens (DELETE, authenticated)

### `qr_codes`

| Column          | Type                     | Null | Default                  |
| --------------- | ------------------------ | ---- | ------------------------ |
| `id`            | uuid                     | no   | `gen_random_uuid()`      |
| `code`          | text                     | no   | `private.random_code(8)` |
| `restaurant_id` | uuid                     | no   |                          |
| `table_id`      | uuid                     | yes  |                          |
| `kind`          | qr_kind                  | no   | `'table'::qr_kind`       |
| `scan_count`    | integer                  | no   | `0`                      |
| `created_at`    | timestamp with time zone | no   | `now()`                  |
| `updated_at`    | timestamp with time zone | no   | `now()`                  |

Indexes: `qr_codes_code_key`, `qr_codes_pkey`, `qr_codes_restaurant_idx`, `qr_codes_table_idx`

Triggers: `qr_codes_set_updated_at`

Policies:

- members read QR codes (SELECT, authenticated)

### `ratings`

| Column                  | Type                     | Null | Default             |
| ----------------------- | ------------------------ | ---- | ------------------- |
| `id`                    | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_id`         | uuid                     | no   |                     |
| `guest_id`              | uuid                     | yes  |                     |
| `order_id`              | uuid                     | yes  |                     |
| `stars`                 | smallint                 | no   |                     |
| `comment`               | text                     | yes  |                     |
| `private_feedback`      | text                     | yes  |                     |
| `clicked_public_review` | boolean                  | no   | `false`             |
| `created_at`            | timestamp with time zone | no   | `now()`             |
| `updated_at`            | timestamp with time zone | no   | `now()`             |

Indexes: `ratings_guest_idx`, `ratings_order_id_key`, `ratings_pkey`, `ratings_restaurant_idx`

Triggers: `ratings_set_updated_at`

Policies:

- guests and members read ratings (SELECT, authenticated)

### `recent_restaurants`

The restaurants each account opened lately, the newest 10 per account (any account, anonymous sessions too). Opening is not joining: no guest profile, visit or consent. Written only by record_restaurant_open() and redeem_merge_ticket(); diners read and remove their own rows.

| Column           | Type                     | Null | Default |
| ---------------- | ------------------------ | ---- | ------- |
| `user_id`        | uuid                     | no   |         |
| `restaurant_id`  | uuid                     | no   |         |
| `last_opened_at` | timestamp with time zone | no   | `now()` |

Indexes: `recent_restaurants_pkey`, `recent_restaurants_restaurant_idx`, `recent_restaurants_user_opened_idx`

Policies:

- diners read their own recent restaurants (SELECT, authenticated)
- diners remove their own recent restaurants (DELETE, authenticated)

### `redemption_attempts`

| Column          | Type                     | Null | Default             |
| --------------- | ------------------------ | ---- | ------------------- |
| `id`            | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_id` | uuid                     | no   |                     |
| `code_tried`    | text                     | no   |                     |
| `result`        | redemption_result        | no   |                     |
| `reward_id`     | uuid                     | yes  |                     |
| `staff_id`      | uuid                     | yes  |                     |
| `device_id`     | uuid                     | yes  |                     |
| `ip`            | inet                     | yes  |                     |
| `created_at`    | timestamp with time zone | no   | `clock_timestamp()` |

Indexes: `redemption_attempts_device_idx`, `redemption_attempts_pkey`, `redemption_attempts_restaurant_idx`, `redemption_attempts_reward_idx`, `redemption_attempts_staff_idx`

Triggers: `redemption_attempts_append_only`

Policies:

- members read redemption attempts (SELECT, authenticated)

### `referrals`

| Column              | Type                     | Null | Default                      |
| ------------------- | ------------------------ | ---- | ---------------------------- |
| `id`                | uuid                     | no   | `gen_random_uuid()`          |
| `referrer_guest_id` | uuid                     | no   |                              |
| `restaurant_id`     | uuid                     | no   |                              |
| `code`              | text                     | no   | `private.random_code(8)`     |
| `referred_guest_id` | uuid                     | yes  |                              |
| `status`            | referral_status          | no   | `'pending'::referral_status` |
| `created_at`        | timestamp with time zone | no   | `now()`                      |
| `updated_at`        | timestamp with time zone | no   | `now()`                      |

Indexes: `referrals_code_key`, `referrals_pkey`, `referrals_referred_idx`, `referrals_referrer_idx`, `referrals_restaurant_idx`

Triggers: `referrals_set_updated_at`

Policies:

- guests and members read referrals (SELECT, authenticated)

### `restaurant_leads`

Restaurants that pre-signed up on the opening-soon page, with proof of consent. Personal data: no client access; written only through submit_restaurant_lead().

| Column                   | Type                     | Null | Default             |
| ------------------------ | ------------------------ | ---- | ------------------- |
| `id`                     | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_name`        | text                     | no   |                     |
| `contact_name`           | text                     | no   |                     |
| `email`                  | text                     | no   |                     |
| `phone`                  | text                     | yes  |                     |
| `city`                   | text                     | yes  |                     |
| `locale`                 | text                     | no   | `'en'::text`        |
| `source_path`            | text                     | no   |                     |
| `invite_wording_version` | text                     | no   |                     |
| `invite_wording_hash`    | text                     | no   |                     |
| `news_opt_in`            | boolean                  | no   | `false`             |
| `news_wording_version`   | text                     | yes  |                     |
| `news_wording_hash`      | text                     | yes  |                     |
| `terms_version`          | text                     | no   |                     |
| `privacy_version`        | text                     | no   |                     |
| `utm_source`             | text                     | yes  |                     |
| `utm_medium`             | text                     | yes  |                     |
| `utm_campaign`           | text                     | yes  |                     |
| `utm_term`               | text                     | yes  |                     |
| `utm_content`            | text                     | yes  |                     |
| `referrer_host`          | text                     | yes  |                     |
| `device_class`           | text                     | yes  |                     |
| `browser_language`       | text                     | yes  |                     |
| `created_at`             | timestamp with time zone | no   | `clock_timestamp()` |
| `notified_at`            | timestamp with time zone | yes  |                     |
| `withdrawn_at`           | timestamp with time zone | yes  |                     |

Indexes: `restaurant_leads_created_idx`, `restaurant_leads_email_key`, `restaurant_leads_pkey`

Policies: none (no client access).

### `restaurant_members`

| Column          | Type                     | Null | Default             |
| --------------- | ------------------------ | ---- | ------------------- |
| `id`            | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_id` | uuid                     | no   |                     |
| `user_id`       | uuid                     | no   |                     |
| `role`          | member_role              | no   |                     |
| `created_at`    | timestamp with time zone | no   | `now()`             |
| `updated_at`    | timestamp with time zone | no   | `now()`             |

Indexes: `restaurant_members_pkey`, `restaurant_members_restaurant_id_user_id_key`, `restaurant_members_user_idx`

Triggers: `restaurant_members_keep_one_owner`, `restaurant_members_set_updated_at`

Policies:

- members read the member list (SELECT, authenticated)

### `restaurants`

One row per restaurant. Diners see live and paused restaurants only, through get_restaurant_profile().

| Column               | Type                     | Null | Default                        |
| -------------------- | ------------------------ | ---- | ------------------------------ |
| `id`                 | uuid                     | no   | `gen_random_uuid()`            |
| `slug`               | text                     | no   |                                |
| `name`               | text                     | no   |                                |
| `status`             | restaurant_status        | no   | `'draft'::restaurant_status`   |
| `timezone`           | text                     | no   | `'America/Toronto'::text`      |
| `address_line1`      | text                     | yes  |                                |
| `address_line2`      | text                     | yes  |                                |
| `city`               | text                     | yes  |                                |
| `region`             | text                     | yes  |                                |
| `postal_code`        | text                     | yes  |                                |
| `country`            | text                     | no   | `'CA'::text`                   |
| `phone`              | text                     | yes  |                                |
| `cuisine`            | text                     | yes  |                                |
| `logo_path`          | text                     | yes  |                                |
| `theme`              | jsonb                    | yes  |                                |
| `hours`              | jsonb                    | no   | `'[]'::jsonb`                  |
| `ordering_mode`      | ordering_mode            | no   | `'abar_screen'::ordering_mode` |
| `external_order_url` | text                     | yes  |                                |
| `pos_provider`       | pos_provider             | no   | `'none'::pos_provider`         |
| `google_review_url`  | text                     | yes  |                                |
| `currency`           | text                     | no   | `'CAD'::text`                  |
| `settings`           | jsonb                    | no   | `'{}'::jsonb`                  |
| `created_by`         | uuid                     | yes  |                                |
| `created_at`         | timestamp with time zone | no   | `now()`                        |
| `updated_at`         | timestamp with time zone | no   | `now()`                        |
| `page_theme`         | jsonb                    | yes  |                                |
| `create_request_id`  | uuid                     | yes  |                                |
| `opened_at`          | timestamp with time zone | yes  |                                |
| `deleted_at`         | timestamp with time zone | yes  |                                |
| `whole_menu_halal`   | boolean                  | no   | `false`                        |
| `halal_certified_by` | text                     | yes  |                                |

Indexes: `restaurants_create_request_once`, `restaurants_pkey`, `restaurants_slug_key`, `restaurants_status_idx`

Triggers: `hold_ordering`, `restaurants_set_updated_at`

Policies:

- members read their restaurants (SELECT, authenticated)
- members update their restaurants (UPDATE, authenticated)

### `rewards`

| Column                 | Type                     | Null | Default                   |
| ---------------------- | ------------------------ | ---- | ------------------------- |
| `id`                   | uuid                     | no   | `gen_random_uuid()`       |
| `offer_id`             | uuid                     | no   |                           |
| `guest_id`             | uuid                     | no   |                           |
| `restaurant_id`        | uuid                     | no   |                           |
| `code`                 | text                     | no   |                           |
| `status`               | reward_status            | no   | `'active'::reward_status` |
| `issued_at`            | timestamp with time zone | no   | `now()`                   |
| `expires_at`           | timestamp with time zone | no   |                           |
| `redeemed_at`          | timestamp with time zone | yes  |                           |
| `redeemed_by_staff_id` | uuid                     | yes  |                           |
| `redeemed_device_id`   | uuid                     | yes  |                           |
| `rules_snapshot`       | jsonb                    | no   |                           |
| `created_at`           | timestamp with time zone | no   | `now()`                   |
| `updated_at`           | timestamp with time zone | no   | `now()`                   |
| `points_spent`         | integer                  | yes  |                           |
| `request_id`           | uuid                     | yes  |                           |
| `title`                | text                     | no   |                           |
| `description`          | text                     | no   |                           |
| `order_id`             | uuid                     | yes  |                           |
| `bill_id`              | uuid                     | yes  |                           |
| `starts_at`            | timestamp with time zone | yes  |                           |

Indexes: `rewards_active_code_per_restaurant`, `rewards_bill_idx`, `rewards_guest_idx`, `rewards_issued_idx`, `rewards_offer_idx`, `rewards_order_idx`, `rewards_pkey`, `rewards_redeemed_by_staff_idx`, `rewards_redeemed_device_idx`, `rewards_redeemed_idx`, `rewards_request_once`, `rewards_restaurant_status_idx`

Triggers: `rewards_broadcast`, `rewards_name`, `rewards_set_updated_at`

Policies:

- guests and members read rewards (SELECT, authenticated)

### `staff`

| Column          | Type                     | Null | Default             |
| --------------- | ------------------------ | ---- | ------------------- |
| `id`            | uuid                     | no   | `gen_random_uuid()` |
| `restaurant_id` | uuid                     | no   |                     |
| `display_name`  | text                     | no   |                     |
| `pin_hash`      | text                     | yes  |                     |
| `active`        | boolean                  | no   | `true`              |
| `last_used_at`  | timestamp with time zone | yes  |                     |
| `created_at`    | timestamp with time zone | no   | `now()`             |
| `updated_at`    | timestamp with time zone | no   | `now()`             |

Indexes: `staff_id_restaurant_id_key`, `staff_pkey`, `staff_restaurant_idx`

Triggers: `staff_lose_pin`, `staff_set_updated_at`

Policies:

- members read staff (SELECT, authenticated)

### `tags`

Global list of allergen, diet and other tags. Covers Health Canada's priority allergens.

| Column       | Type                     | Null | Default |
| ------------ | ------------------------ | ---- | ------- |
| `code`       | text                     | no   |         |
| `kind`       | tag_kind                 | no   |         |
| `label_key`  | text                     | no   |         |
| `position`   | integer                  | no   | `0`     |
| `created_at` | timestamp with time zone | no   | `now()` |

Indexes: `tags_pkey`

Policies:

- anyone reads tags (SELECT, anon, authenticated)

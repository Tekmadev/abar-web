# Changelog: @tekmadev/abar-shared

Every release lists what the React Native app (`Tekmadev/abar`) must update.
Versions follow semver; before 1.0, a breaking change bumps the minor version.

## 0.2.0-next.0 (prerelease for the app's M2 screens)

An early build of 0.2.0 so the app can build its M2 screens before the database step is reviewed and merged. It has everything listed under 0.2.0 below. Use the copy, constants, consent wording and input schemas now. The new database functions are in the types, but they are not on `abar-dev` until 0.2.0 itself ships, so calls to them fail until then. Install it by its exact version; it is published under the `next` tag, so it never becomes `latest`. Names may still change in review; 0.2.0 will list any change.

## 0.2.0 (app sign-in support)

Everything the app needs for M2: phone sign-in, anonymous browsing before claiming, the first-name step, the push primer and Profile. New database functions, the push consent statement, copy, constants and schemas. One breaking change, to a schema nothing used yet (`UpdateConsentInput`).

- New database functions, in `Database['public']['Functions']` from `/db`. Call them with `supabase.rpc(name, args)`; each one acts for the signed-in caller, so none takes a user id. A "real account" below is one that signed in with a phone number, not an anonymous session.
  - `register_push_token({ p_expo_push_token, p_platform, p_app_version? })` returns nothing. Any signed-in session, anonymous ones included. Saves this phone's Expo token (`ExponentPushToken[...]` or `ExpoPushToken[...]`, at most 200 characters); a token saved for another account moves to the caller, and a disabled one is turned back on. `p_platform` is `ios` or `android`; `p_app_version` is optional, at most 40 characters.
  - `unregister_push_token({ p_expo_push_token })` returns nothing. Works signed in or not (knowing the token is the proof), so call it on sign-out. It disables the token; an unknown token is quietly ignored, a malformed one is an error.
  - `ensure_guest({ p_first_name })` returns the guest id. A real account with a confirmed phone. Creates the guest profile from the confirmed number and the trimmed first name (1 to 60 characters, no line breaks). An existing profile comes back unchanged and the name is ignored, so it is safe to call after every sign-in.
  - `update_consent({ p_restaurant_id, p_channel, p_granted, p_wording_version, p_source })` returns the new consent record's id. A real account with a guest profile (call `ensure_guest` first). `p_restaurant_id` null means Abar-wide; the generated type says `string`, so pass `null as unknown as string` for now. `p_source` is `web_settings`, `app_settings` or `app_push_primer`. `p_wording_version` must be a version the database knows, for the same channel: for push, `CONSENT_WORDING_VERSIONS.push`. A restaurant's own consent needs a visit or claim there first.
  - `create_merge_ticket()` returns a token of 64 lowercase hex characters. Anonymous sessions only. Single use, valid for 10 minutes, at most 5 open at once.
  - `redeem_merge_ticket({ p_token })` returns `{ orders_moved, orders_skipped, push_tokens_moved, chat_sessions_moved }`; parse it with `RedeemMergeTicketResult`. A real account only, and not the session that made the ticket. Moves the anonymous session's orders, push tokens and menu chats to the caller. An order the account already has from the same checkout attempt stays behind and is counted in `orders_skipped`.
  - Errors carry a Postgres code: `42501` when the caller may not do this (not signed in, an anonymous session, phone not confirmed, no guest profile, no visit or claim at that restaurant), `22023` for a bad argument (malformed token, bad first name, unknown wording version, wrong channel, unknown merge ticket), `23514` when a rule says no (such as too many open tickets, or a ticket that expired or was already used).
  - The `consent_source` enum gains `app_push_primer`. The two new tables, `consent_wordings` and `merge_tickets`, have no client access: use the functions.
- New `@tekmadev/abar-shared/consent-wordings` (also in the root entry): `CONSENT_WORDINGS`, `CONSENT_WORDING_VERSIONS` (`push: 'push-2026-12'`), `consentWording(purpose)` with the text, version, channel, locale and SHA-256, and the types `ConsentWordingPurpose` and `ConsentWording`. Show `consentWording('push').text` word for word and send only its version; the database records the hash itself. Never edit a statement in place: a changed statement gets a new version.
- New copy keys:
  - `signIn.*`: `phoneTitle`, `phoneBody`, `sendCode`, `codeTitle`, `codeSentTo` (`{phone}`), `changeNumber`, `resend`, `resendIn` (counted), `resendReady`, `codeResent`, `verify`, `rewardsFound` (counted), `nameTitle` and `nameBody`. The first-name field's label is the existing `fields.firstName`.
  - `signInError.*`: `invalid_phone`, `invalid_code`, `too_many_attempts`, `sms_failed`, `network`, `session_expired` and `unavailable`.
  - `consent.push`: the push consent statement (the same text as `consentWording('push').text`).
  - In `app`: `onboarding.*` (`skip`, `getStarted`, and `title` and `body` for `scan`, `ask` and `rewards`), `pushPrimer.*` (`title`, `body`, `turnOn`, `notNow`, `blocked`, `openSettings`, `exampleReward`, `exampleBirthday`), `notificationChannels.*` (`name` and `description` for the Android channels `orders`, `rewards` and `offers`), `profile.*` (`signIn`, `signInBody`, `signedInAs` (`{phone}`), `signOut`, `signOutTitle`, `signOutBody`, `deleteAccount`, `language`), `language.system`, `language.comingSoon` and `authGate.*` (`title`, `body`, `cta`). The existing `app.tabs`, `app.placeholder` and `app.permissions` keys are unchanged.
- New constants (`/constants`, also in the root entry): `SMS_RESEND_WAIT_SECONDS` (60, the same as Supabase Auth's `auth.sms.max_frequency`; a test checks `supabase/config.jsonc`) and `LOCALE_NAMES` (`{ en: 'English', fr: 'Français' }`, each language named in its own language). `LOCALES` is still `['en']`.
- New schemas (`/schemas`): `EnsureGuestInput` (with `FirstName`), `UnregisterPushTokenInput` (with `ExpoPushToken`), `RedeemMergeTicketInput` (with `MergeTicketToken`), `RedeemMergeTicketResult`, and the lists `CLIENT_CONSENT_SOURCES`, `CONSENT_CHANNELS` and `PUSH_PLATFORMS` (type `ClientConsentSource`). The input schemas use camelCase; map each field to its `p_` argument, such as `expoPushToken` to `p_expo_push_token`.
- `RegisterPushTokenInput` now matches the database exactly: tokens up to 200 characters, and `appVersion` is trimmed, at most 40 characters, and null when blank or left out (it may now be omitted). The function's generated type takes `p_app_version?: string`, so send `appVersion ?? undefined`.
- Breaking: `UpdateConsentInput` needs `source`, one of `CLIENT_CONSENT_SOURCES`. Nothing used it before this release, so no code has to change.
- Unchanged: tokens, themes, rules, and the phone helpers (still +1, Canada and the US).
- Coming in 0.3.0: French. `LOCALES` gains `fr`, the French copy arrives, and `app.language.comingSoon` will likely go.

**App action (M2):** bump to `@tekmadev/abar-shared@0.2.0` (exact version). Start the "send a new code" countdown from `SMS_RESEND_WAIT_SECONDS` and show it with `tPlural('signIn.resendIn', secondsLeft)`. After the code, call `ensure_guest` with the name from the first-name step (check it with `EnsureGuestInput`). When the number belongs to an account that already exists, call `create_merge_ticket()` while still in the anonymous session, sign in to that account, then call `redeem_merge_ticket` with the token, so the session's orders, push tokens and menu chats follow. On the push primer, show `consentWording('push').text`; after the phone's permission prompt, call `register_push_token` (check it with `RegisterPushTokenInput`) and record the answer with `update_consent` (`p_channel: 'push'`, `p_wording_version: CONSENT_WORDING_VERSIONS.push`, `p_source: 'app_push_primer'`, or `'app_settings'` from Profile). Call `unregister_push_token` on sign-out. Build the language row in Profile from `LOCALE_NAMES` and `app.language.*`.

## 0.1.0 (W1)

The database is in, so the app can start phase M2. New entry points for the data model; nothing existing was removed or renamed.

- `@tekmadev/abar-shared/db`: generated types for every table, view, function and enum (`Database`, `Tables<'rewards'>`, `TablesInsert`, `TablesUpdate`, `Enums<'order_status'>`), named enum types (`OrderStatus`, `RewardStatus`, `OfferKind`, ...) and `Constants` (enum values at runtime). Use `Database` with `createClient<Database>()`.
- `@tekmadev/abar-shared/schemas` (zod 4.6.7, now a dependency): schemas for every JSON column and API payload.
  - Public data: `RestaurantProfile` and `PublishedMenu` (the output of `get_restaurant_profile(slug)` and `get_published_menu(slug)`, which anyone can call), `RestaurantTheme`, `OpeningHours`, `MenuItemExtras`.
  - Payloads the app sends: `PlaceOrderInput` and `CartLineInput`, `ClaimWelcomeInput`, `UpdateConsentInput`, `UpdateGuestProfileInput` and `Birthday`, `RegisterPushTokenInput`, `SubmitRatingInput`, `MenuChatInput`, `RedeemRewardInput`.
  - Stored documents: `RewardRules`, `VariantSnapshot`, `ModifierSnapshot`, `OrderLineRecord`, `AutomationConfigs`, `RestaurantSettings`, `MenuImportResult`, `OfferInput`.
- `@tekmadev/abar-shared/rules` (also in the root entry): `priceCart`, `priceLine`, `resolveModifiers`, `defaultSelection`, `checkRedeemable`, `effectiveRewardStatus`, `rewardExpiresAt`, `normalizeRewardCode`, `formatRewardCode`, `rewardQrPayload` and `parseRewardQrPayload` (`abar://redeem/<code>`), `canTransition`, `dinerOrderStep`, `isOpenAt`, `localMoment`. Pure functions; the server is the authority and runs the same rules.
- `@tekmadev/abar-shared/constants` (also in the root entry): `TAG_CODES`, `ALLERGEN_CODES`, `DIET_CODES`, `TAG_STATUSES`, `ITEM_BADGES`, `CODE_ALPHABET`, `REWARD_CODE_LENGTH` and limits.
- New copy keys: `tags.*` (19 tag labels), `tagStatus.*` (`Contains {tag}`, `May contain {tag}`, `No {tag}`, `Ask staff about {tag}`), `badges.*`, `cartIssue.*` (one per pricing issue code; `too_few_options` and `too_many_options` are counted), `redeemResult.*`.

**App action (M2):** bump to `@tekmadev/abar-shared@0.1.0` (exact version). Type the Supabase client with `Database` from `/db`. Read the menu and profile with the two public functions and parse them with `PublishedMenu` and `RestaurantProfile` from `/schemas`. Show only the tags in the menu (they are owner-confirmed) and "Ask staff" (`safety.askStaff`) when `allergens_unconfirmed` is true. Show running cart totals with `priceCart` and issue messages from `cartIssue.*`; the server prices the order again. Show reward codes with `formatRewardCode` and encode QR codes with `rewardQrPayload`.

## 0.0.2 (W0)

Copy for the app's design system (M1), plural support, the shared phone helpers (for M2 sign-in), and the opening-soon page on the web.

- `@tekmadev/abar-shared/copy`: new `tPlural(key, count, vars?)` and `createPluralTranslator(locale)`. Counted phrases are `{ one, other }` objects; `tPlural` picks the form for the count and fills `{count}`. The plural rules are written out per locale, so the app does not need `Intl.PluralRules`. New types: `PluralKey`, `PluralForms`, `PluralVars`.
- New copy keys: `quantity.*` (`add`, `addItem`, `increase`, `decrease`, `remove`, `count`), `cart.viewOrder`, `cart.itemCount` (counted), `rating.value`, `rating.rate`, `countdown.daysLeft` and `countdown.hoursLeft` (counted), `countdown.expires`, `countdown.expired`, `code.yours`, `code.tellServer`, `code.copy`, `code.copied`, `qr.label`, `chat.thinking`, `chat.you`, `chat.assistant`, `reward.ready`, `reward.stamps`.
- New subpath `@tekmadev/abar-shared/phone` (also re-exported from the root): `NANP_DIGITS`, `nanpDigits`, `formatNanp`, `isCompleteNanp`, `toE164`, moved from the web app so both apps format numbers as they are typed and build E.164 the same way. Display formatting only; the server still validates numbers.
- Also new: `launch.*` (the web's opening-soon page).
- No breaking changes. Tokens and themes are unchanged.

**App action:** bump to `@tekmadev/abar-shared@0.0.2` (exact version). Use `t('quantity.addItem', { item })` for the add button's accessible name and `tPlural('cart.itemCount', count)` for counted phrases. For the phone field, import from `@tekmadev/abar-shared/phone`.

## 0.0.1 (W0)

First release, so the app can start phase M0.

- `@tekmadev/abar-shared/tokens`: `tokens` (colors, typography, fontFamilies, fontWeights, spacing, space, radius, layout, elevation, motion, defaultTheme), `demoThemes` (the six canvas themes) and CSS helpers for the web.
- `@tekmadev/abar-shared/theme`: WCAG contrast helpers and the `ThemeColors` type.
- `@tekmadev/abar-shared/copy`: English copy skeleton with a type-checked `t(key, vars)`, including `app.tabs.*`, `app.placeholder.body` and `app.permissions.camera` for the app.
- `@tekmadev/abar-shared/features`: `hasFeature(restaurant, feature)`, always `true` in the MVP.
- `@tekmadev/abar-shared/tokens.json`: every token as plain JSON.

**App action:** install `@tekmadev/abar-shared@0.0.1` (exact version) and build the Unistyles theme from `tokens`.

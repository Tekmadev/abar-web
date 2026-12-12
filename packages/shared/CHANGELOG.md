# Changelog: @tekmadev/abar-shared

Every release lists what the React Native app (`Tekmadev/abar`) must update.
Versions follow semver; before 1.0, a breaking change bumps the minor version.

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

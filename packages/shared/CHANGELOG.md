# Changelog: @tekmadev/abar-shared

Every release lists what the React Native app (`Tekmadev/abar`) must update.
Versions follow semver; before 1.0, a breaking change bumps the minor version.

## 0.0.2 (W0)

Copy for the app's design system (M1), plural support, the shared phone helpers (for M2 sign-in), and the opening-soon page on the web.

- `@tekmadev/abar-shared/copy`: new `tPlural(key, count, vars?)` and `createPluralTranslator(locale)`. Counted phrases are `{ one, other }` objects; `tPlural` picks the form for the count and fills `{count}`. The plural rules are written out per locale, so the app does not need `Intl.PluralRules`. New types: `PluralKey`, `PluralForms`, `PluralVars`.
- New copy keys: `quantity.*` (`add`, `addItem`, `increase`, `decrease`, `remove`, `count`), `cart.viewOrder`, `cart.itemCount` (counted), `rating.value`, `rating.rate`, `countdown.daysLeft` and `countdown.hoursLeft` (counted), `countdown.expires`, `countdown.expired`, `code.yours`, `code.tellServer`, `code.copy`, `code.copied`, `qr.label`, `chat.thinking`, `chat.you`, `chat.assistant`, `reward.ready`, `reward.stamps`.
- New subpath `@tekmadev/abar-shared/phone` (also re-exported from the root): `NANP_DIGITS`, `nanpDigits`, `formatNanp`, `isCompleteNanp`, `toE164`, moved from the web app so both apps format numbers as they are typed and build E.164 the same way. Display formatting only; the server still validates numbers.
- Also new: `brand.nativeName` ("আবার", mark it `lang="bn"`) and `launch.*` (the web's opening-soon page).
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

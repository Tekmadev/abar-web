# Changelog: @tekmadev/abar-shared

Every release lists what the React Native app (`Tekmadev/abar`) must update.
Versions follow semver; before 1.0, a breaking change bumps the minor version.

## 0.0.1 (W0)

First release, so the app can start phase M0.

- `@tekmadev/abar-shared/tokens`: `tokens` (colors, typography, fontFamilies, fontWeights, spacing, space, radius, layout, elevation, motion, defaultTheme), `demoThemes` (the six canvas themes) and CSS helpers for the web.
- `@tekmadev/abar-shared/theme`: WCAG contrast helpers and the `ThemeColors` type.
- `@tekmadev/abar-shared/copy`: English copy skeleton with a type-checked `t(key, vars)`, including `app.tabs.*`, `app.placeholder.body` and `app.permissions.camera` for the app.
- `@tekmadev/abar-shared/features`: `hasFeature(restaurant, feature)`, always `true` in the MVP.
- `@tekmadev/abar-shared/tokens.json`: every token as plain JSON.

**App action:** install `@tekmadev/abar-shared@0.0.1` (exact version) and build the Unistyles theme from `tokens`.

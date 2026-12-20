# @tekmadev/abar-shared

Design tokens, copy, schemas and business rules shared by the Abar web app (`Tekmadev/abar-web`) and the React Native app (`Tekmadev/abar`).

Pure TypeScript compiled to ES2020 modules. No Node, DOM or React Native imports, so it runs in Next.js, React Native (Metro) and Deno.

## Install (React Native app)

The package is published to GitHub Packages. Add an `.npmrc`:

```
@tekmadev:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

`NODE_AUTH_TOKEN` is a GitHub token with `read:packages`. Pin an exact version:

```
pnpm add @tekmadev/abar-shared@0.2.0 --save-exact
```

## Entry points

| Import                                   | Contents                                                                                                   |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `@tekmadev/abar-shared/tokens`           | `tokens`, `colors`, `typography`, `spacing`, `radius`, `elevation`, `motion`, `demoThemes`, `defaultTheme` |
| `@tekmadev/abar-shared/theme`            | Contrast helpers (`contrastRatio`, `meetsContrast`) and `ThemeColors`                                      |
| `@tekmadev/abar-shared/copy`             | `t(key, vars)`, `tPlural(key, count)`, `en`, `LOCALES`, `createTranslator(locale)`                         |
| `@tekmadev/abar-shared/features`         | `hasFeature(restaurant, feature)`                                                                          |
| `@tekmadev/abar-shared/business`         | The business details Abar shows where it asks for consent (`BUSINESS_DETAILS`)                             |
| `@tekmadev/abar-shared/consent`          | Versioned consent statements with the SHA-256 of the exact text shown (`leadConsentWording`)               |
| `@tekmadev/abar-shared/consent-wordings` | The consent statements with their versions (`consentWording('push')`, `CONSENT_WORDING_VERSIONS`)          |
| `@tekmadev/abar-shared/legal`            | Versions of the terms of use and the privacy notice (`LEGAL_VERSIONS`) and their text hashes               |
| `@tekmadev/abar-shared/phone`            | Phone formatting while typing and E.164 (`formatNanp`, `toE164`)                                           |
| `@tekmadev/abar-shared/constants`        | Tag codes, badges, the code alphabet, limits, `SMS_RESEND_WAIT_SECONDS` and `LOCALE_NAMES`                 |
| `@tekmadev/abar-shared/menu-limits`      | The limits of editing and importing a menu, for staff screens and the server; not in the root entry        |
| `@tekmadev/abar-shared/db`               | Generated database types (`Database`, `Tables<'orders'>`, enum types) and `Constants`                      |
| `@tekmadev/abar-shared/schemas`          | Zod schemas for every JSON column and API payload (needs `zod`, a dependency)                              |
| `@tekmadev/abar-shared/rules`            | Cart pricing, modifier validation, reward validity, reward codes, order status, opening hours              |
| `@tekmadev/abar-shared/tokens.json`      | All tokens as JSON                                                                                         |
| `@tekmadev/abar-shared/tokens.css`       | Tokens as CSS variables (web only)                                                                         |

```ts
import { tokens } from '@tekmadev/abar-shared/tokens';
import { t } from '@tekmadev/abar-shared/copy';

tokens.colors.ink; // '#1F1B16'
tokens.typography.h1; // { fontFamily: 'heading', fontWeight: 800, fontSize: 26, lineHeight: 32, letterSpacing: -0.13 }
t('a11y.stepOf', { current: 2, total: 4 }); // 'Step 2 of 4'
```

```ts
import { PublishedMenu, PlaceOrderInput } from '@tekmadev/abar-shared/schemas';
import { priceCart, formatRewardCode } from '@tekmadev/abar-shared/rules';

const menu = PublishedMenu.parse(await rpc('get_published_menu', { p_slug: 'bella-casa' }));
const cart = priceCart(menu, lines, new Date()); // the server runs the same check
formatRewardCode('K7M3QP'); // 'K7M-3QP'
```

The root entry (`@tekmadev/abar-shared`) re-exports everything except the schemas, so screens that only need tokens, copy or rules do not load zod.

## Database types

`src/db/database.types.ts` is generated from the migrations by `pnpm db:types` at the repo root (it reads the local Supabase stack, or the database in `ABAR_TYPES_DB_URL`). CI regenerates it and fails when the committed file is out of date. Never edit it by hand.

## Releasing

1. Bump `version` in `package.json` and add a `CHANGELOG.md` entry that tells the app what to change.
2. Merge to `main`, then push a tag `shared-v<version>` (for example `shared-v0.0.1`).
3. The `Publish shared package` workflow builds, tests and publishes it.

When the app needs a change before its pull request can merge, publish a prerelease instead: set `version` to, for example, `0.2.0-next.0`, add a `CHANGELOG.md` entry, and tag that commit on the pull request's branch once its CI is green. The workflow publishes it under the `next` tag, so it never becomes `latest`. Set the version back to the final number before merging.

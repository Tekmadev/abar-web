import { tokens } from './all';
import { demoThemes } from './themes';

/**
 * The `tokens.json` document: every token as plain JSON, for design tools and any
 * consumer that cannot import TypeScript. Generated; the committed copy in
 * `src/tokens/tokens.json` is checked against this in tests.
 */
export function buildTokensJson(): string {
  const document = {
    $schema: 'https://abar.food/schemas/tokens/v1',
    $description:
      'Abar design tokens. Generated from packages/shared/src/tokens by `pnpm --filter @tekmadev/abar-shared build`. Do not edit by hand.',
    ...tokens,
    demoThemes,
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}

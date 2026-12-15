import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { buildTokensJson } from './json';

describe('tokens.json', () => {
  it('is valid JSON with every token group', () => {
    const doc = JSON.parse(buildTokensJson()) as Record<string, unknown>;
    for (const key of [
      'colors',
      'pageStatusColors',
      'typography',
      'fontFamilies',
      'spacing',
      'radius',
      'elevation',
      'motion',
      'defaultTheme',
      'demoThemes',
    ]) {
      expect(doc, key).toHaveProperty(key);
    }
  });

  it('the committed copy matches the TypeScript source (run `pnpm --filter @tekmadev/abar-shared build` to refresh)', () => {
    const committed = readFileSync(new URL('./tokens.json', import.meta.url), 'utf8');
    expect(committed).toBe(buildTokensJson());
  });
});

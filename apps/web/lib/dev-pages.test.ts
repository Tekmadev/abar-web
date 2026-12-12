/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { isDevPagesEnabled } from './dev-pages';

describe('isDevPagesEnabled', () => {
  it('never shows dev pages on Vercel production, even with the flag', () => {
    expect(isDevPagesEnabled({ vercelEnv: 'production', nodeEnv: 'production', flag: true })).toBe(
      false,
    );
  });

  it('shows them on Vercel previews and development', () => {
    expect(isDevPagesEnabled({ vercelEnv: 'preview', nodeEnv: 'production', flag: false })).toBe(
      true,
    );
    expect(
      isDevPagesEnabled({ vercelEnv: 'development', nodeEnv: 'development', flag: false }),
    ).toBe(true);
  });

  it('outside Vercel, shows them in development or when the flag is set', () => {
    expect(isDevPagesEnabled({ vercelEnv: undefined, nodeEnv: 'development', flag: false })).toBe(
      true,
    );
    expect(isDevPagesEnabled({ vercelEnv: undefined, nodeEnv: 'test', flag: false })).toBe(true);
    expect(isDevPagesEnabled({ vercelEnv: undefined, nodeEnv: 'production', flag: false })).toBe(
      false,
    );
    expect(isDevPagesEnabled({ vercelEnv: undefined, nodeEnv: 'production', flag: true })).toBe(
      true,
    );
  });
});

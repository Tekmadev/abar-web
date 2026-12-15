import { describe, expect, it } from 'vitest';

import { qrRedirectPath, retryPath } from './qr';

describe('qrRedirectPath', () => {
  const resolved = {
    restaurant_slug: 'bella-casa',
    restaurant_name: 'Bella Casa',
    table_id: '00000000-0000-4000-8000-0000000e2e12',
    table_label: '12',
    kind: 'table' as const,
  };

  it("opens the restaurant's menu, with the table when the code is a table's", () => {
    expect(qrRedirectPath(resolved)).toBe('/r/bella-casa?t=12');
    expect(qrRedirectPath({ ...resolved, table_label: 'Patio 3' })).toBe(
      '/r/bella-casa?t=Patio%203',
    );
    expect(qrRedirectPath({ ...resolved, table_id: null, table_label: null })).toBe(
      '/r/bella-casa',
    );
    expect(qrRedirectPath({ ...resolved, table_label: '  ' })).toBe('/r/bella-casa');
  });
});

describe('retryPath', () => {
  it('links back to the scan, only for something that can be a code', () => {
    expect(retryPath('7kq2-mxpa')).toBe('/q/7KQ2MXPA');
    expect(retryPath(['7KQ2MXPA', 'other'])).toBe('/q/7KQ2MXPA');
    expect(retryPath(undefined)).toBeNull();
    expect(retryPath('https://evil.example')).toBeNull();
  });
});

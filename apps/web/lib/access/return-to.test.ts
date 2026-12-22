import { describe, expect, it } from 'vitest';

import { teamReturnPath } from './return-to';

describe('teamReturnPath', () => {
  it('keeps restaurants, QR codes, rewards, the Orders screen and the dashboard', () => {
    for (const path of [
      '/q/7KQ2MXPA',
      '/g/K7M3QP2AK7M3QP2A',
      '/r/bella-casa',
      '/r/bella-casa?t=12',
      '/r/bella-casa/order/3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f/claim',
      '/rewards/0b6c5f1e-8a8f-4a52-9a8e-2c9c5f0c1d2e',
      '/orders',
      '/orders/redeem?code=ABC',
      '/dashboard',
      '/dashboard/menu',
    ]) {
      expect(teamReturnPath(path)).toBe(path);
    }
  });

  it('keeps nothing else: the home page, sign-in addresses, other pages and empty areas', () => {
    for (const path of [
      undefined,
      '',
      '/',
      '/auth/callback?code=one-time',
      '/access',
      '/opening-soon',
      '/dev/components',
      '/r/',
      '/q/',
      '/g/',
      '/ordersx',
      '/dashboards',
    ]) {
      expect(teamReturnPath(path)).toBeNull();
    }
  });

  it('can only ever name a path on this site', () => {
    for (const path of [
      'https://example.test/r/bella-casa',
      '//example.test/r/bella-casa',
      '/\\example.test',
      'r/bella-casa',
      '/r/bella casa',
      '/r/bella-casa\u0000',
      '/r/bella-casa\n',
      `/r/${'a'.repeat(300)}`,
    ]) {
      expect(teamReturnPath(path)).toBeNull();
    }
  });
});

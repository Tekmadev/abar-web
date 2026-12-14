import { describe, expect, it } from 'vitest';

import { appUpdateStatus } from './app-updates';

describe('appUpdateStatus', () => {
  const latest = { build_number: 5, min_supported_build: 4 };

  it('is current with nothing recorded', () => {
    expect(appUpdateStatus(3, null)).toBe('current');
    expect(appUpdateStatus(3, undefined)).toBe('current');
  });

  it('is current on the newest build or a newer one', () => {
    expect(appUpdateStatus(5, latest)).toBe('current');
    expect(appUpdateStatus(6, latest)).toBe('current');
  });

  it('offers a newer build while the running one still works', () => {
    expect(appUpdateStatus(4, latest)).toBe('available');
    expect(appUpdateStatus(1, { build_number: 5, min_supported_build: null })).toBe('available');
  });

  it('requires the update below the oldest working build', () => {
    expect(appUpdateStatus(3, latest)).toBe('required');
    expect(appUpdateStatus(1, latest)).toBe('required');
  });

  it('treats a running build it cannot read as current', () => {
    expect(appUpdateStatus(Number.NaN, latest)).toBe('current');
    expect(appUpdateStatus(0, latest)).toBe('current');
    expect(appUpdateStatus(2.5, latest)).toBe('current');
  });
});

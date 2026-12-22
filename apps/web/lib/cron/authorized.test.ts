/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { isCronAuthorized } from './authorized';

// A fictional, obviously fake secret.
const SECRET = 'fake-cron-secret-'.padEnd(40, 'x');
const AUTH = `Bearer ${SECRET}`;

describe('isCronAuthorized', () => {
  it('accepts exactly "Bearer <CRON_SECRET>"', () => {
    expect(isCronAuthorized(AUTH, SECRET)).toBe(true);
  });

  it.each([
    ['no header', null],
    ['an empty header', ''],
    ['the secret without Bearer', SECRET],
    ['another scheme', `Basic ${SECRET}`],
    ['a lowercase scheme', `bearer ${SECRET}`],
    ['a wrong secret of the same length', `Bearer ${'y'.repeat(SECRET.length)}`],
    ['the secret cut short', AUTH.slice(0, -1)],
    ['the secret with more after it', `${AUTH}x`],
    ['a trailing space', `${AUTH} `],
  ])('refuses %s', (_name, header) => {
    expect(isCronAuthorized(header, SECRET)).toBe(false);
  });
});

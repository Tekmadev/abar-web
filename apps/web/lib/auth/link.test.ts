import { describe, expect, it } from 'vitest';

import { DINER_ID, DINER_PHONE } from '@/test/auth-fixture';

import { decodeLink, encodeLink, linkMatches } from './link';

const link = { token: 'c'.repeat(64), phone: DINER_PHONE, userId: DINER_ID };

describe('the pending Google link cookie', () => {
  it('reads back what it wrote', () => {
    expect(decodeLink(encodeLink(link))).toEqual(link);
  });

  it('reads anything else as no link', () => {
    const encode = (value: unknown) =>
      Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
    expect(decodeLink(undefined)).toBeNull();
    expect(decodeLink('not base64 json')).toBeNull();
    expect(decodeLink(encode([link.token, link.phone]))).toBeNull();
    expect(decodeLink(encode(['short', link.phone, link.userId]))).toBeNull();
    expect(decodeLink(encode([link.token, '4165550123', link.userId]))).toBeNull();
    expect(decodeLink(encode([link.token, link.phone, 'someone']))).toBeNull();
    expect(decodeLink('a'.repeat(600))).toBeNull();
  });

  it('matches only the number and the account it was made for', () => {
    expect(linkMatches(link, DINER_PHONE, DINER_ID)).toBe(true);
    expect(linkMatches(link, '+14165550188', DINER_ID)).toBe(false);
    expect(linkMatches(link, DINER_PHONE, '9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a')).toBe(false);
    expect(linkMatches(link, DINER_PHONE, undefined)).toBe(false);
    expect(linkMatches(null, DINER_PHONE, DINER_ID)).toBe(false);
  });
});

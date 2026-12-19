import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { REWARD_QR_PREFIX } from './codes';
import {
  ABAR_SITE_URL,
  type AbarLink,
  groupLink,
  parseAbarLink,
  qrCodeLink,
  restaurantLink,
} from './links';

const REWARD_ID = '2f1c9a54-7b3e-4c1d-9a8f-0e6b5d4c3b2a';

describe('parseAbarLink', () => {
  it('reads a table QR code', () => {
    expect(parseAbarLink('https://abar.food/q/K7M3QP2A')).toEqual({ kind: 'qr', code: 'K7M3QP2A' });
  });

  it('accepts the www host, http, any case, a trailing slash and surrounding space', () => {
    const forms = [
      'https://www.abar.food/q/K7M3QP2A',
      'http://abar.food/q/K7M3QP2A',
      'HTTPS://ABAR.FOOD/Q/k7m3qp2a',
      'https://abar.food/q/K7M3QP2A/',
      ' https://abar.food/q/K7M3QP2A\n',
      'https://abar.food/q/K7M3QP2A?utm_source=table#top',
    ];
    for (const form of forms) {
      expect(parseAbarLink(form), form).toEqual({ kind: 'qr', code: 'K7M3QP2A' });
    }
  });

  it('reads the app scheme', () => {
    expect(parseAbarLink('abar://q/K7M3QP2A')).toEqual({ kind: 'qr', code: 'K7M3QP2A' });
    expect(parseAbarLink('abar://r/bella-casa?t=12')).toEqual({
      kind: 'restaurant',
      slug: 'bella-casa',
      table: '12',
    });
    expect(parseAbarLink(`abar://rewards/${REWARD_ID}`)).toEqual({ kind: 'reward', id: REWARD_ID });
  });

  it('reads an invitation to a group order', () => {
    const group = { kind: 'group', code: 'K7M3QP2AK7M3QP2A' };
    expect(parseAbarLink('https://abar.food/g/K7M3QP2AK7M3QP2A')).toEqual(group);
    expect(parseAbarLink('abar://g/k7m3qp2ak7m3qp2a')).toEqual(group);
    expect(parseAbarLink(groupLink('k7m3-qp2a-k7m3-qp2a'))).toEqual(group);
    // Shorter, longer, and with a letter that codes never have.
    for (const code of ['K7M3QP2A', 'K7M3QP2AK7M3QP2AK', 'K7M3QP2AK7M3QP2O']) {
      expect(parseAbarLink(`https://abar.food/g/${code}`), code).toBeNull();
      expect(() => groupLink(code), code).toThrow('Not a group code.');
    }
  });

  it('reads a restaurant page, with or without a table', () => {
    expect(parseAbarLink('https://abar.food/r/bella-casa')).toEqual({
      kind: 'restaurant',
      slug: 'bella-casa',
      table: null,
    });
    expect(parseAbarLink('https://abar.food/r/Bella-Casa?t=Patio+1')).toEqual({
      kind: 'restaurant',
      slug: 'bella-casa',
      table: 'Patio 1',
    });
    expect(parseAbarLink('https://abar.food/r/bella-casa?x=1&t=Patio%202')).toMatchObject({
      table: 'Patio 2',
    });
  });

  it('drops a table it cannot use, but keeps the restaurant', () => {
    for (const query of ['t=', 't=%20', `t=${'9'.repeat(31)}`, 't=%E0%A4%A']) {
      expect(parseAbarLink(`https://abar.food/r/bella-casa?${query}`), query).toEqual({
        kind: 'restaurant',
        slug: 'bella-casa',
        table: null,
      });
    }
  });

  it('reads a reward', () => {
    expect(parseAbarLink(`https://abar.food/rewards/${REWARD_ID.toUpperCase()}`)).toEqual({
      kind: 'reward',
      id: REWARD_ID,
    });
  });

  it('refuses anything that is not an Abar link', () => {
    const others = [
      '',
      'K7M3QP2A',
      'https://abar.food',
      'https://abar.food/',
      'https://abar.food/q',
      'https://abar.food/q/K7M3QP20',
      'https://abar.food/q/K7M3QP2A/extra',
      'https://abar.food/menu/K7M3QP2A',
      'https://abar.food/r/-bad-',
      'https://abar.food/r/a',
      'https://abar.food/r/bella_casa',
      'https://abar.food/rewards/not-a-uuid',
      'https://abar.food:8443/q/K7M3QP2A',
      'https://abar.food.example.com/q/K7M3QP2A',
      'https://example.com/q/K7M3QP2A',
      'https://abar.food@example.com/q/K7M3QP2A',
      'https://dashboard.abar.food/q/K7M3QP2A',
      'ftp://abar.food/q/K7M3QP2A',
      'abar:/q/K7M3QP2A',
      'abar://redeem/K7M3QP',
      `${REWARD_QR_PREFIX}K7M3QP`,
      'https://abar.food/q/%E0%A4%A',
    ];
    for (const other of others) expect(parseAbarLink(other), other).toBeNull();
  });

  it('never throws, and only returns codes, slugs and ids in their stored forms', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (tail) => {
        for (const input of [tail, `https://abar.food/${tail}`, `abar://${tail}`]) {
          const link: AbarLink | null = parseAbarLink(input);
          if (link?.kind === 'qr') expect(link.code).toMatch(/^[2-9A-HJKMNP-TV-Z]{6,12}$/);
          if (link?.kind === 'restaurant') expect(link.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
          if (link?.kind === 'reward') expect(link.id).toBe(link.id.toLowerCase());
        }
      }),
    );
  });
});

describe('links to share', () => {
  it('builds the link in a table QR code', () => {
    expect(qrCodeLink('k7m3-qp2a')).toBe(`${ABAR_SITE_URL}/q/K7M3QP2A`);
    expect(parseAbarLink(qrCodeLink('K7M3QP2A'))).toEqual({ kind: 'qr', code: 'K7M3QP2A' });
    expect(() => qrCodeLink('nope')).toThrow();
  });

  it("builds a restaurant's page", () => {
    expect(restaurantLink('bella-casa')).toBe('https://abar.food/r/bella-casa');
    expect(() => restaurantLink('Not a slug')).toThrow();
  });
});

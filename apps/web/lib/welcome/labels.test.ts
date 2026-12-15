import { describe, expect, it } from 'vitest';

import { seedProfile } from '@/test/restaurant-fixture';

import { offerRulesLines, rewardDate, rulesLines, timeLeft } from './labels';

describe("a gift's conditions", () => {
  it('lists each one in words', () => {
    expect(
      rulesLines(
        {
          kind: 'welcome',
          minSpendCents: 2000,
          dineInOnly: true,
          validDays: [1, 2, 3],
          validTime: { start: '11:30', end: '15:00' },
          expiryDays: 14,
        },
        'CAD',
      ),
    ).toEqual([
      'When you spend $20 or more',
      'Dine-in only',
      'On Monday, Tuesday and Wednesday',
      'From 11:30 a.m. to 3 p.m.',
    ]);
  });

  it('has none for a gift without conditions, or every day', () => {
    expect(
      rulesLines(
        {
          kind: 'welcome',
          minSpendCents: null,
          dineInOnly: false,
          validDays: [0, 1, 2, 3, 4, 5, 6],
          validTime: null,
          expiryDays: 7,
        },
        'CAD',
      ),
    ).toEqual([]);
  });

  it('reads an offer as its reward will have it', () => {
    const profile = seedProfile('bella-casa');
    if (profile.welcome_offer === null) throw new Error('The seed has an offer.');
    expect(offerRulesLines(profile.welcome_offer, profile.currency)).toEqual([
      'When you spend $20 or more',
      'Dine-in only',
    ]);
  });
});

describe("a gift's dates", () => {
  const expires = '2026-12-29T15:00:00Z';

  it('counts whole days, then hours on the last day', () => {
    expect(timeLeft(expires, new Date('2026-12-15T15:00:00Z'))).toBe('14 days left');
    expect(timeLeft(expires, new Date('2026-12-28T14:00:00Z'))).toBe('2 days left');
    expect(timeLeft(expires, new Date('2026-12-28T15:00:00Z'))).toBe('24 hours left');
    expect(timeLeft(expires, new Date('2026-12-29T14:30:00Z'))).toBe('1 hour left');
    expect(timeLeft(expires, new Date('2026-12-29T15:00:00Z'))).toBeNull();
  });

  it("writes the date in the restaurant's time zone", () => {
    expect(rewardDate('2026-12-30T03:00:00Z', 'America/Toronto')).toBe('December 29, 2026');
    expect(rewardDate('2026-12-30T03:00:00Z', 'America/Halifax')).toBe('December 29, 2026');
    expect(rewardDate('2026-12-30T05:00:00Z', 'America/Toronto')).toBe('December 30, 2026');
  });
});

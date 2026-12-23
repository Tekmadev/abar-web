import { describe, expect, it } from 'vitest';

import { seedProfile } from '@/test/restaurant-fixture';

import { offerRulesLines, rewardDate, rewardNames, rulesLines, timeLeft } from './labels';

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

describe('rewardNames', () => {
  const gift = { title: 'Welcome to Bella Casa', reward_description: 'A free tiramisu.' };

  it('calls a gift what the guest gets, and says where it is from', () => {
    expect(rewardNames({ ...gift, points_spent: null })).toEqual({
      what: 'A free tiramisu.',
      more: 'Welcome to Bella Casa',
    });
    // From a server that does not say what was paid yet.
    expect(rewardNames(gift)).toEqual({
      what: 'A free tiramisu.',
      more: 'Welcome to Bella Casa',
    });
  });

  it('calls a reward bought with points by its name', () => {
    expect(
      rewardNames({ title: 'Free coffee', reward_description: 'Any size.', points_spent: 1000 }),
    ).toEqual({ what: 'Free coffee', more: 'Any size.' });
  });

  it('says it once when the title and the description are the same', () => {
    const same = { title: 'Free tiramisu', reward_description: 'Free tiramisu' };
    expect(rewardNames({ ...same, points_spent: null })).toEqual({
      what: 'Free tiramisu',
      more: '',
    });
    expect(rewardNames({ ...same, points_spent: 1000 }).more).toBe('');
  });

  it('never leaves a reward without a name', () => {
    expect(rewardNames({ title: 'Free coffee', reward_description: '' })).toEqual({
      what: 'Free coffee',
      more: '',
    });
  });
});

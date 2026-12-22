import { describe, expect, it } from 'vitest';

import type { RewardRules } from '../schemas/rewards';
import {
  checkRedeemable,
  effectiveRewardStatus,
  isValidAt,
  meetsMinSpend,
  rewardExpiresAt,
  rewardRulesFromOffer,
  startsLater,
} from './rewards';
import { type LocalMoment, minutesOfDay } from './time';

const at = (day: number, time: string): LocalMoment => ({
  day,
  minutes: minutesOfDay(time),
  date: '2026-12-11',
});

const winback: RewardRules = {
  kind: 'winback',
  minSpendCents: 3000,
  dineInOnly: true,
  validDays: [2, 3, 4],
  validTime: { start: '11:30', end: '15:00' },
  expiryDays: 21,
};

describe('rewardRulesFromOffer', () => {
  it('copies the rules, trimming seconds from Postgres times', () => {
    expect(
      rewardRulesFromOffer({
        kind: 'winback',
        min_spend_cents: 3000,
        dine_in_only: true,
        valid_days: [2, 3, 4],
        valid_start_time: '11:30:00',
        valid_end_time: '15:00:00',
        expiry_days: 21,
      }),
    ).toEqual(winback);
  });

  it('has no time window when the offer has none', () => {
    expect(
      rewardRulesFromOffer({
        kind: 'welcome',
        min_spend_cents: null,
        dine_in_only: false,
        valid_days: null,
        valid_start_time: null,
        valid_end_time: null,
        expiry_days: 14,
      }).validTime,
    ).toBeNull();
  });
});

describe('expiry', () => {
  it('adds whole days', () => {
    expect(rewardExpiresAt(new Date('2026-12-11T15:00:00Z'), 14).toISOString()).toBe(
      '2026-12-25T15:00:00.000Z',
    );
    expect(() => rewardExpiresAt(new Date(), 0)).toThrow();
    expect(() => rewardExpiresAt(new Date(), 1.5)).toThrow();
  });

  it('an active reward past its expiry is expired', () => {
    const reward = { status: 'active' as const, expires_at: '2026-12-25T15:00:00Z' };
    expect(effectiveRewardStatus(reward, new Date('2026-12-25T14:59:59Z'))).toBe('active');
    expect(effectiveRewardStatus(reward, new Date('2026-12-25T15:00:00Z'))).toBe('expired');
    expect(
      effectiveRewardStatus({ ...reward, status: 'redeemed' }, new Date('2027-01-01T00:00:00Z')),
    ).toBe('redeemed');
  });
});

describe('isValidAt', () => {
  it('checks days and the time window', () => {
    expect(isValidAt(winback, at(3, '12:00'))).toBe(true);
    expect(isValidAt(winback, at(3, '16:00'))).toBe(false);
    expect(isValidAt(winback, at(5, '12:00'))).toBe(false);
  });

  it('checks days alone when there is no window, and nothing when neither is set', () => {
    expect(isValidAt({ ...winback, validTime: null }, at(2, '23:00'))).toBe(true);
    expect(isValidAt({ ...winback, validTime: null }, at(0, '12:00'))).toBe(false);
    expect(isValidAt({ ...winback, validTime: null, validDays: null }, at(0, '03:00'))).toBe(true);
  });
});

describe('checkRedeemable', () => {
  const reward = {
    status: 'active' as const,
    expires_at: '2026-12-30T00:00:00Z',
    rules_snapshot: winback,
  };
  const now = new Date('2026-12-16T17:00:00Z');

  it('allows a valid reward and lists what staff should confirm', () => {
    expect(checkRedeemable(reward, now, at(3, '12:00'))).toEqual({
      ok: true,
      conditions: { minSpendCents: 3000, dineInOnly: true },
    });
  });

  it('names why a reward cannot be used', () => {
    expect(checkRedeemable(reward, new Date('2026-12-31T00:00:00Z'), at(3, '12:00'))).toEqual({
      ok: false,
      reason: 'expired',
    });
    expect(checkRedeemable({ ...reward, status: 'redeemed' }, now, at(3, '12:00'))).toEqual({
      ok: false,
      reason: 'already_redeemed',
    });
    expect(checkRedeemable({ ...reward, status: 'void' }, now, at(3, '12:00'))).toEqual({
      ok: false,
      reason: 'void',
    });
    expect(checkRedeemable({ ...reward, status: 'expired' }, now, at(3, '12:00'))).toEqual({
      ok: false,
      reason: 'expired',
    });
    expect(checkRedeemable(reward, now, at(6, '12:00'))).toEqual({
      ok: false,
      reason: 'not_valid_now',
    });
  });

  it('a gift for the next visit waits for it', () => {
    const gift = { ...reward, starts_at: '2026-12-16T17:00:01Z' };
    expect(startsLater(gift, now)).toBe(true);
    expect(checkRedeemable(gift, now, at(3, '12:00'))).toEqual({
      ok: false,
      reason: 'not_valid_now',
    });
    const later = new Date('2026-12-16T17:00:01Z');
    expect(startsLater(gift, later)).toBe(false);
    expect(checkRedeemable(gift, later, at(3, '12:00')).ok).toBe(true);
    expect(startsLater({ starts_at: null }, now)).toBe(false);
    expect(startsLater({}, now)).toBe(false);
  });
});

it('meetsMinSpend', () => {
  expect(meetsMinSpend(winback, 2999)).toBe(false);
  expect(meetsMinSpend(winback, 3000)).toBe(true);
  expect(meetsMinSpend({ ...winback, minSpendCents: null }, 0)).toBe(true);
});

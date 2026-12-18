import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { cleanMoney, currencySymbol, moneyCents } from './money';

describe('an amount as it is typed', () => {
  it('keeps digits, one decimal mark and two decimals', () => {
    expect(cleanMoney('64.95')).toBe('64.95');
    expect(cleanMoney('64,95')).toBe('64.95');
    expect(cleanMoney('$ 64.9')).toBe('64.9');
    expect(cleanMoney('64.')).toBe('64.');
    expect(cleanMoney('64.957')).toBe('64.95');
    expect(cleanMoney('6.4.9')).toBe('6.49');
    expect(cleanMoney('0064')).toBe('64');
    expect(cleanMoney('0.50')).toBe('0.50');
    expect(cleanMoney('.5')).toBe('.5');
    expect(cleanMoney('-12')).toBe('12');
    expect(cleanMoney('abc')).toBe('');
  });

  it('is read in cents', () => {
    expect(moneyCents('64.95')).toBe(6495);
    expect(moneyCents('64')).toBe(6400);
    expect(moneyCents('64.')).toBe(6400);
    expect(moneyCents('64.9')).toBe(6490);
    expect(moneyCents('.5')).toBe(50);
    expect(moneyCents('0')).toBe(0);
    expect(moneyCents('')).toBeNull();
    expect(moneyCents('.')).toBeNull();
  });

  it('never loses a cent', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 500_000 }), (cents) => {
        expect(moneyCents(cleanMoney((cents / 100).toFixed(2)))).toBe(cents);
      }),
    );
  });
});

it("a restaurant's currency has the symbol of its menu", () => {
  expect(currencySymbol('CAD')).toBe('$');
  expect(currencySymbol('USD')).toBe('$');
  expect(currencySymbol('EUR')).toBe('€');
});

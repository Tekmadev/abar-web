/** @vitest-environment node */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { formatNanp, isCompleteNanp, nanpDigits, toE164 } from './phone';

// 555-01xx numbers are reserved for fiction, so tests never hold a real number.
describe('nanpDigits', () => {
  it('keeps digits and drops a leading country code', () => {
    expect(nanpDigits('(416) 555-0182')).toBe('4165550182');
    expect(nanpDigits('+1 416 555 0182')).toBe('4165550182');
    expect(nanpDigits('14165550182')).toBe('4165550182');
  });

  it('caps the number at ten digits', () => {
    expect(nanpDigits('41655501829999')).toBe('4165550182');
  });
});

describe('formatNanp', () => {
  it.each([
    ['', ''],
    ['4', '(4'],
    ['416', '(416'],
    ['4165', '(416) 5'],
    ['416555', '(416) 555'],
    ['4165550', '(416) 555-0'],
    ['4165550182', '(416) 555-0182'],
    ['abc', ''],
  ])('formats %s as %s', (input, expected) => {
    expect(formatNanp(input)).toBe(expected);
  });

  it('is stable when formatting its own output', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^\d{0,10}$/), (digits) => {
        const once = formatNanp(digits);
        expect(formatNanp(once)).toBe(once);
        expect(nanpDigits(once)).toBe(digits);
      }),
    );
  });
});

describe('isCompleteNanp and toE164', () => {
  it('accepts complete numbers', () => {
    expect(isCompleteNanp('(416) 555-0182')).toBe(true);
    expect(toE164('(416) 555-0182')).toBe('+14165550182');
  });

  it('rejects incomplete or impossible numbers', () => {
    expect(isCompleteNanp('416555018')).toBe(false);
    expect(isCompleteNanp('0165550182')).toBe(false);
    expect(isCompleteNanp('4161550182')).toBe(false);
    expect(toE164('416')).toBeUndefined();
  });
});

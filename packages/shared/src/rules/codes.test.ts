import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { CODE_ALPHABET, REWARD_CODE_LENGTH } from '../constants';
import {
  formatRewardCode,
  isRewardCode,
  normalizeRewardCode,
  parseRewardQrPayload,
  REWARD_QR_PREFIX,
  rewardQrPayload,
} from './codes';

const rewardCode = fc
  .array(fc.constantFrom(...CODE_ALPHABET.split('')), {
    minLength: REWARD_CODE_LENGTH,
    maxLength: REWARD_CODE_LENGTH,
  })
  .map((chars) => chars.join(''));

describe('reward codes', () => {
  it('normalize what people type or read out', () => {
    expect(normalizeRewardCode('k7m-3qp')).toBe('K7M3QP');
    expect(normalizeRewardCode(' K7M 3QP ')).toBe('K7M3QP');
  });

  it('reject characters people misread instead of guessing', () => {
    for (const typed of ['K7M-3Q0', 'K7M-3QO', 'K7M-3Q1', 'K7M-3QI', 'K7M-3QL', 'K7M-3QU']) {
      expect(normalizeRewardCode(typed)).toBeNull();
    }
    expect(normalizeRewardCode('K7M3Q')).toBeNull();
    expect(normalizeRewardCode('K7M3QPP')).toBeNull();
  });

  it('format as ABC-123 and round-trip', () => {
    expect(formatRewardCode('K7M3QP')).toBe('K7M-3QP');
    fc.assert(
      fc.property(rewardCode, (code) => {
        expect(isRewardCode(code)).toBe(true);
        expect(normalizeRewardCode(formatRewardCode(code).toLowerCase())).toBe(code);
      }),
    );
  });

  it('never accept a code outside the alphabet', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 12 }), (typed) => {
        const code = normalizeRewardCode(typed);
        if (code !== null) expect(isRewardCode(code)).toBe(true);
      }),
    );
  });

  it('refuse to format or encode a bad code', () => {
    expect(() => formatRewardCode('nope')).toThrow();
    expect(() => rewardQrPayload('nope')).toThrow();
  });
});

describe('reward QR payloads', () => {
  it('round-trip', () => {
    expect(rewardQrPayload('K7M3QP')).toBe(`${REWARD_QR_PREFIX}K7M3QP`);
    fc.assert(
      fc.property(rewardCode, (code) => {
        expect(parseRewardQrPayload(rewardQrPayload(code))).toBe(code);
      }),
    );
  });

  it('ignore anything else', () => {
    expect(parseRewardQrPayload('https://example.com/K7M3QP')).toBeNull();
    expect(parseRewardQrPayload(`${REWARD_QR_PREFIX}K7M3Q0`)).toBeNull();
  });
});

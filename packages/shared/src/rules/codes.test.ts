import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  ACCOUNT_CODE_LENGTH,
  CODE_ALPHABET,
  QR_CODE_LENGTH,
  QR_CODE_MAX_LENGTH,
  QR_CODE_MIN_LENGTH,
  REWARD_CODE_LENGTH,
} from '../constants';
import {
  ACCOUNT_QR_PREFIX,
  accountQrPayload,
  formatAccountCode,
  formatQrCode,
  formatRewardCode,
  isAccountCode,
  isQrCode,
  isRewardCode,
  normalizeAccountCode,
  normalizeQrCode,
  normalizeRewardCode,
  parseAccountQrPayload,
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

const qrCode = fc
  .array(fc.constantFrom(...CODE_ALPHABET.split('')), {
    minLength: QR_CODE_MIN_LENGTH,
    maxLength: QR_CODE_MAX_LENGTH,
  })
  .map((chars) => chars.join(''));

describe('account codes', () => {
  const accountCode = fc
    .array(fc.constantFrom(...CODE_ALPHABET.split('')), {
      minLength: ACCOUNT_CODE_LENGTH,
      maxLength: ACCOUNT_CODE_LENGTH,
    })
    .map((chars) => chars.join(''));

  it('are read as they are shown, in any case', () => {
    fc.assert(
      fc.property(accountCode, (code) => {
        expect(isAccountCode(code)).toBe(true);
        expect(normalizeAccountCode(formatAccountCode(code))).toBe(code);
        expect(normalizeAccountCode(` ${code.toLowerCase()} `)).toBe(code);
      }),
    );
    expect(formatAccountCode('K7M3QP2A')).toBe('K7M3-QP2A');
  });

  it('are not reward codes, and misread characters are rejected', () => {
    expect(normalizeAccountCode('K7M3QP')).toBeNull();
    expect(normalizeAccountCode('K7M3QP2O')).toBeNull();
    expect(normalizeRewardCode('K7M3QP2A')).toBeNull();
    expect(() => formatAccountCode('K7M3QP')).toThrow();
  });

  it('are in the QR code as a payload of their own', () => {
    fc.assert(
      fc.property(accountCode, (code) => {
        expect(parseAccountQrPayload(accountQrPayload(code))).toBe(code);
        expect(parseRewardQrPayload(accountQrPayload(code))).toBeNull();
      }),
    );
    expect(parseAccountQrPayload('K7M3QP2A')).toBeNull();
    expect(parseAccountQrPayload(`${ACCOUNT_QR_PREFIX}K7M3QP`)).toBeNull();
    expect(parseAccountQrPayload(`${REWARD_QR_PREFIX}K7M3QP`)).toBeNull();
    expect(() => accountQrPayload('K7M3QP')).toThrow();
  });
});

describe('QR codes', () => {
  it('normalize what a diner types from under the QR code', () => {
    expect(normalizeQrCode('k7m3-qp2a')).toBe('K7M3QP2A');
    expect(normalizeQrCode(' K7M3 QP2A ')).toBe('K7M3QP2A');
    expect(normalizeQrCode('K7M3\tQP2A')).toBe('K7M3QP2A');
  });

  it('reject characters people misread instead of guessing', () => {
    for (const typed of [
      'K7M3-QP20',
      'K7M3-QP2O',
      'K7M3-QP21',
      'K7M3-QP2I',
      'K7M3-QP2L',
      'K7M3-QP2U',
    ]) {
      expect(normalizeQrCode(typed)).toBeNull();
    }
  });

  it('accept 6 to 12 characters, as the database does', () => {
    expect(QR_CODE_LENGTH).toBe(8);
    expect(normalizeQrCode('K7M3Q')).toBeNull();
    expect(normalizeQrCode('K7M3QP')).toBe('K7M3QP');
    expect(normalizeQrCode('K7M3QP2AK7M3')).toBe('K7M3QP2AK7M3');
    expect(normalizeQrCode('K7M3QP2AK7M3Q')).toBeNull();
    expect(normalizeQrCode('')).toBeNull();
  });

  it('format in groups of four, as printed, and round-trip', () => {
    expect(formatQrCode('K7M3QP2A')).toBe('K7M3-QP2A');
    expect(formatQrCode('K7M3QP')).toBe('K7M3-QP');
    expect(formatQrCode('K7M3QP2AK7M3')).toBe('K7M3-QP2A-K7M3');
    fc.assert(
      fc.property(qrCode, (code) => {
        expect(isQrCode(code)).toBe(true);
        expect(normalizeQrCode(formatQrCode(code).toLowerCase())).toBe(code);
      }),
    );
  });

  it('never accept a code outside the alphabet', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 16 }), (typed) => {
        const code = normalizeQrCode(typed);
        if (code !== null) expect(isQrCode(code)).toBe(true);
      }),
    );
  });

  it('refuse to format a bad code', () => {
    expect(() => formatQrCode('nope')).toThrow();
  });
});

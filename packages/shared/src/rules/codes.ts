import { CODE_ALPHABET, REWARD_CODE_LENGTH } from '../constants';

/** What a reward's QR code holds; the staff scanner reads it. */
export const REWARD_QR_PREFIX = 'abar://redeem/';

const REWARD_CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${String(REWARD_CODE_LENGTH)}}$`);

/** Whether `value` is a reward code in its stored form (`K7M3QP`). */
export function isRewardCode(value: string): boolean {
  return REWARD_CODE_PATTERN.test(value);
}

/**
 * Turns what someone typed or read out (`k7m-3qp`, `K7M 3QP`) into the stored form, or
 * `null` when it cannot be a reward code. Characters outside the alphabet are rejected,
 * not guessed, so a misread code fails instead of matching someone else's reward.
 */
export function normalizeRewardCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  return isRewardCode(code) ? code : null;
}

/** `K7M3QP` -> `K7M-3QP`, the form shown to guests and staff. */
export function formatRewardCode(code: string): string {
  if (!isRewardCode(code)) throw new Error('Not a reward code.');
  return `${code.slice(0, 3)}-${code.slice(3)}`;
}

/** The text encoded in a reward's QR code. */
export function rewardQrPayload(code: string): string {
  if (!isRewardCode(code)) throw new Error('Not a reward code.');
  return `${REWARD_QR_PREFIX}${code}`;
}

/** Reads a scanned QR code; `null` when it is not an Abar reward. */
export function parseRewardQrPayload(payload: string): string | null {
  if (!payload.startsWith(REWARD_QR_PREFIX)) return null;
  const code = payload.slice(REWARD_QR_PREFIX.length);
  return isRewardCode(code) ? code : null;
}

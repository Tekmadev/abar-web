import {
  ACCOUNT_CODE_LENGTH,
  CODE_ALPHABET,
  GROUP_CODE_LENGTH,
  QR_CODE_MAX_LENGTH,
  QR_CODE_MIN_LENGTH,
  REWARD_CODE_LENGTH,
} from '../constants';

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

/** What the QR code of a guest's account holds; the staff scanner reads it to give points. */
export const ACCOUNT_QR_PREFIX = 'abar://guest/';

const ACCOUNT_CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${String(ACCOUNT_CODE_LENGTH)}}$`);

/** Whether `value` is an account code in its stored form (`K7M3QP2A`). */
export function isAccountCode(value: string): boolean {
  return ACCOUNT_CODE_PATTERN.test(value);
}

/** Turns a typed account code into the stored form, or `null`, as `normalizeRewardCode` does. */
export function normalizeAccountCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  return isAccountCode(code) ? code : null;
}

/** `K7M3QP2A` -> `K7M3-QP2A`, the form shown under the guest's QR code. */
export function formatAccountCode(code: string): string {
  if (!isAccountCode(code)) throw new Error('Not an account code.');
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** The text encoded in the QR code of a guest's account. */
export function accountQrPayload(code: string): string {
  if (!isAccountCode(code)) throw new Error('Not an account code.');
  return `${ACCOUNT_QR_PREFIX}${code}`;
}

/** Reads a scanned QR code; `null` when it is not a guest's account. */
export function parseAccountQrPayload(payload: string): string | null {
  if (!payload.startsWith(ACCOUNT_QR_PREFIX)) return null;
  const code = payload.slice(ACCOUNT_QR_PREFIX.length);
  return isAccountCode(code) ? code : null;
}

const GROUP_CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${String(GROUP_CODE_LENGTH)}}$`);

/** Turns the code in a group's link into the stored form, or `null`, as the others do. */
export function normalizeGroupCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  return GROUP_CODE_PATTERN.test(code) ? code : null;
}

const QR_CODE_PATTERN = new RegExp(
  `^[${CODE_ALPHABET}]{${String(QR_CODE_MIN_LENGTH)},${String(QR_CODE_MAX_LENGTH)}}$`,
);

/**
 * Whether `value` is a QR code in its stored form (`K7M3QP2A`): the code in
 * `abar.food/q/<code>`, printed under the QR code on a table so a diner can type it.
 */
export function isQrCode(value: string): boolean {
  return QR_CODE_PATTERN.test(value);
}

/**
 * Turns what a diner typed (`k7m3-qp2a`, `K7M3 QP2A`) into the stored form, or `null` when it
 * cannot be a QR code. Like reward codes, misread characters are rejected, not guessed. The
 * database reads codes the same way (`private.normalize_qr_code`).
 */
export function normalizeQrCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  return isQrCode(code) ? code : null;
}

/** `K7M3QP2A` -> `K7M3-QP2A`: groups of four, as printed under the QR code. */
export function formatQrCode(code: string): string {
  if (!isQrCode(code)) throw new Error('Not a QR code.');
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}

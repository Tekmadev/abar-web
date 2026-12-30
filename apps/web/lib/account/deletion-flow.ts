import type { AccountDeletion, AccountDeletionBlock } from '@tekmadev/abar-shared/schemas';

import type { AuthError } from '@/lib/auth/gotrue';

/** What `/delete-account` shows once the number is confirmed. */
export type DeletionStep =
  | { step: 'confirm'; account: Pick<AccountDeletion, 'rewards' | 'restaurants_with_points'> }
  /** Something its owner has to end first. */
  | { step: 'blocked'; reason: AccountDeletionBlock }
  /** The number has no account. */
  | { step: 'none' };

/** The code is too long ago: the number again. */
export interface BackToNumber {
  step: 'number';
}

export type SendDeletionCodeResult = { ok: true } | { ok: false; error: AuthError };

export type VerifyDeletionCodeResult =
  { ok: true; next: DeletionStep } | { ok: false; error: AuthError };

/** `next`: where the page goes. Not ok: it stays, and the person can try again. */
export type DeletionStepResult = { ok: true; next: DeletionStep | BackToNumber } | { ok: false };

export type DeleteAccountActionResult =
  { ok: true; next: DeletionStep | BackToNumber | { step: 'done' } } | { ok: false };

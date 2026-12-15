import 'server-only';

import { createWindowLimiter, type LimitWindow } from '@/lib/rate-limit';

export type { LimitWindow };

/**
 * Limits on the "not saved" email (submit.ts), which goes when the database cannot be reached.
 * The database's own limits (5 per IP in 10 minutes, 20 per IP a day, 500 attempts and 200
 * leads a day) run inside `submit_restaurant_lead()`, so none of them applies at exactly that
 * moment. Without a limit here, a script could send one email to the Abar team per request, and
 * use up Resend's sending quota, for as long as the database is down or too busy to answer in
 * time (a burst of requests can cause that on its own).
 *
 * The counts live in the memory of one server instance. Vercel reuses an instance for many
 * requests, so they hold for a busy instance, but a new instance starts from zero: a real but
 * partial limit (lib/rate-limit.ts). The Vercel WAF rule (docs/RUNBOOK.md) is the limit at the network.
 */

export interface BackupEmailLimits {
  /** Per IP (its HMAC), the database's short budget. */
  perIp: LimitWindow;
  /** For the whole instance, whoever sends them. */
  instance: readonly LimitWindow[];
}

const MINUTE = 60_000;

export const BACKUP_EMAIL_LIMITS: BackupEmailLimits = {
  perIp: { max: 5, windowMs: 10 * MINUTE },
  instance: [
    { max: 20, windowMs: 60 * MINUTE },
    { max: 50, windowMs: 24 * 60 * MINUTE },
  ],
};

export interface BackupEmailLimiter {
  /**
   * Counts one "not saved" email for this IP and this instance at `now` (milliseconds), or
   * answers false, counting nothing, when a limit is reached: then no email may be sent. An
   * unknown IP counts only towards the instance's limits, as in the database.
   */
  take(ipHmac: string | undefined, now: number): boolean;
}

export function createBackupEmailLimiter(
  limits: BackupEmailLimits = BACKUP_EMAIL_LIMITS,
): BackupEmailLimiter {
  // The counting lives in lib/rate-limit.ts, shared with the team access code.
  return createWindowLimiter({ perKey: limits.perIp, instance: limits.instance });
}

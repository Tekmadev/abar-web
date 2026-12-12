import 'server-only';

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
 * partial limit. The Vercel WAF rule (docs/RUNBOOK.md) is the limit at the network.
 */

export interface LimitWindow {
  max: number;
  windowMs: number;
}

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

/** How many of these times are inside the window that ends at `now`. */
function countSince(times: readonly number[], now: number, { windowMs }: LimitWindow): number {
  return times.filter((time) => time > now - windowMs).length;
}

export function createBackupEmailLimiter(
  limits: BackupEmailLimits = BACKUP_EMAIL_LIMITS,
): BackupEmailLimiter {
  const longest = Math.max(limits.perIp.windowMs, ...limits.instance.map((w) => w.windowMs));
  // Every email counted, oldest first, and per IP those of its window. Old times are dropped on
  // each call, so neither holds more than the instance limits allow.
  let sent: number[] = [];
  const byIp = new Map<string, number[]>();

  function forget(now: number) {
    sent = sent.filter((time) => time > now - longest);
    for (const [ipHmac, times] of byIp) {
      const recent = times.filter((time) => time > now - limits.perIp.windowMs);
      if (recent.length === 0) byIp.delete(ipHmac);
      else byIp.set(ipHmac, recent);
    }
  }

  return {
    take(ipHmac, now) {
      forget(now);
      if (limits.instance.some((window) => countSince(sent, now, window) >= window.max)) {
        return false;
      }
      const ipTimes = ipHmac === undefined ? [] : (byIp.get(ipHmac) ?? []);
      if (ipHmac !== undefined && countSince(ipTimes, now, limits.perIp) >= limits.perIp.max) {
        return false;
      }
      sent.push(now);
      if (ipHmac !== undefined) byIp.set(ipHmac, [...ipTimes, now]);
      return true;
    },
  };
}

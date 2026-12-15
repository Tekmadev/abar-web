import 'server-only';

/**
 * Sliding-window limits kept in the memory of one server instance: per key (an IP's HMAC) and
 * for the whole instance. Vercel reuses an instance for many requests, so they hold for a busy
 * instance, but a new instance starts from zero: a real but partial limit. Used by the lead
 * form's "not saved" email (leads/backup-limit.ts) and the team access code (access/enter.ts).
 */

export interface LimitWindow {
  max: number;
  windowMs: number;
}

export interface WindowLimits {
  /** Per key, such as an IP's HMAC. */
  perKey: LimitWindow;
  /** For the whole instance, whoever counts. */
  instance: readonly LimitWindow[];
}

export interface WindowLimiter {
  /**
   * Counts one event for this key and this instance at `now` (milliseconds), or answers false,
   * counting nothing, when a limit is reached. An unknown key counts only towards the
   * instance's limits.
   */
  take(key: string | undefined, now: number): boolean;
}

/** How many of these times are inside the window that ends at `now`. */
function countSince(times: readonly number[], now: number, { windowMs }: LimitWindow): number {
  return times.filter((time) => time > now - windowMs).length;
}

export function createWindowLimiter(limits: WindowLimits): WindowLimiter {
  const longest = Math.max(limits.perKey.windowMs, ...limits.instance.map((w) => w.windowMs));
  // Every event counted, oldest first, and per key those of its window. Old times are dropped on
  // each call, so neither holds more than the instance limits allow.
  let counted: number[] = [];
  const byKey = new Map<string, number[]>();

  function forget(now: number) {
    counted = counted.filter((time) => time > now - longest);
    for (const [key, times] of byKey) {
      const recent = times.filter((time) => time > now - limits.perKey.windowMs);
      if (recent.length === 0) byKey.delete(key);
      else byKey.set(key, recent);
    }
  }

  return {
    take(key, now) {
      forget(now);
      if (limits.instance.some((window) => countSince(counted, now, window) >= window.max)) {
        return false;
      }
      const keyTimes = key === undefined ? [] : (byKey.get(key) ?? []);
      if (key !== undefined && countSince(keyTimes, now, limits.perKey) >= limits.perKey.max) {
        return false;
      }
      counted.push(now);
      if (key !== undefined) byKey.set(key, [...keyTimes, now]);
      return true;
    },
  };
}

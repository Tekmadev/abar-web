import 'server-only';

import { createHash, timingSafeEqual } from 'node:crypto';

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/**
 * Whether the `Authorization` header is `Bearer <secret>`, as Vercel's cron jobs send it with
 * CRON_SECRET. Compares SHA-256 digests in constant time, so neither the secret's length nor how
 * much of it matched shows in the response time.
 */
export function isCronAuthorized(header: string | null, secret: string): boolean {
  if (header === null) return false;
  return timingSafeEqual(sha256(header), sha256(`Bearer ${secret}`));
}

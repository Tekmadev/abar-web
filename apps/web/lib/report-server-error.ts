import 'server-only';

import { publicEnv } from '@/lib/env/public';
import { serverEnv } from '@/lib/env/server';

/**
 * The server's counterpart of `reportError()` (lib/report-error.ts, which runs in the
 * browser): sends an error to Sentry when Sentry is configured, and waits until it is sent,
 * so it also works from `after()` on a serverless function. Errors must not carry personal
 * data: describe what failed, never what a person typed. `area` groups errors in Sentry.
 */
export async function reportServerError(error: unknown, area: string): Promise<void> {
  if (!(serverEnv.SENTRY_DSN ?? publicEnv.NEXT_PUBLIC_SENTRY_DSN)) return;
  const Sentry = await import('@sentry/nextjs');
  Sentry.captureException(error, { tags: { area } });
  await Sentry.flush(2000);
}

'use client';

import { publicEnv } from '@/lib/env/public';

/**
 * Sends an error caught by an error boundary to Sentry, when Sentry is configured.
 * Values thrown in client code may not be Error instances, so anything is accepted.
 */
export function reportError(error: unknown): void {
  if (!publicEnv.NEXT_PUBLIC_SENTRY_DSN) return;
  const digest =
    typeof error === 'object' &&
    error !== null &&
    'digest' in error &&
    typeof error.digest === 'string'
      ? error.digest
      : undefined;
  void import('@sentry/nextjs').then((Sentry) => {
    Sentry.captureException(error, digest ? { tags: { digest } } : undefined);
  });
}

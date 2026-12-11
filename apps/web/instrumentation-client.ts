// Runs in the browser before the app hydrates. Sentry loads only when a DSN is configured,
// and as a separate chunk, so it never adds to diner page JavaScript when it is off.
import type * as Sentry from '@sentry/nextjs';

import { sentryOptions } from '@/lib/sentry-options';

type SentryModule = typeof Sentry;

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
let sentry: SentryModule | undefined;

if (dsn) {
  void import('@sentry/nextjs').then((loaded) => {
    loaded.init({
      ...sentryOptions(dsn, process.env.NEXT_PUBLIC_VERCEL_ENV),
      integrations: [loaded.browserTracingIntegration()],
    });
    sentry = loaded;
  });
}

export function onRouterTransitionStart(
  ...args: Parameters<SentryModule['captureRouterTransitionStart']>
): void {
  sentry?.captureRouterTransitionStart(...args);
}

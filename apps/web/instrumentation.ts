import type { Instrumentation } from 'next';

import { sentryOptions } from '@/lib/sentry-options';

const dsn = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN;
const environment = process.env.VERCEL_ENV;

export async function register(): Promise<void> {
  if (!dsn) return;
  const Sentry = await import('@sentry/nextjs');
  Sentry.init({
    ...sentryOptions(dsn, environment),
    release: process.env.VERCEL_GIT_COMMIT_SHA,
  });
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (!dsn) return;
  const { captureRequestError } = await import('@sentry/nextjs');
  captureRequestError(...args);
};

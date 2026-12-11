'use client';

import { lazy, Suspense, useEffect } from 'react';

import { reportError } from '@/lib/report-error';

// Next.js loads every error boundary with the page. The view, with its button and icon,
// loads only when an error actually happens, to keep diner pages under the JS budget.
const ErrorView = lazy(() =>
  import('@/components/errors/error-view').then((module) => ({ default: module.ErrorView })),
);

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    reportError(error);
  }, [error]);

  return (
    <Suspense fallback={null}>
      <ErrorView retry={retry} />
    </Suspense>
  );
}

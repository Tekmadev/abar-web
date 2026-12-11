'use client';

import './globals.css';

import { t } from '@tekmadev/abar-shared/copy';
import { useEffect } from 'react';

import { buttonVariants } from '@/components/ui/button-variants';
import { fontVariables } from '@/lib/fonts';
import { reportError } from '@/lib/report-error';

/**
 * Replaces the root layout when it fails, so it brings its own html, body, styles and fonts.
 * Next.js loads it with every page, so it stays small: button classes only, no components.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    reportError(error);
  }, [error]);

  return (
    <html lang="en" className={fontVariables}>
      <body className="min-h-dvh">
        <main className="mx-auto flex min-h-dvh max-w-phone flex-col items-start justify-center gap-4 px-screen">
          <h1 className="font-heading text-h1 text-ink">{t('errors.generic')}</h1>
          <button
            type="button"
            className={buttonVariants()}
            onClick={() => {
              retry();
            }}
          >
            {t('common.retry')}
          </button>
        </main>
      </body>
    </html>
  );
}

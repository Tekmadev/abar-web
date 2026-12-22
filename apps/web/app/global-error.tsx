'use client';

import './globals.css';

import { t } from '@tekmadev/abar-shared/copy';
import { useEffect } from 'react';

import { fontVariables } from '@/lib/fonts';
import { reportError } from '@/lib/report-error';

/**
 * Replaces the root layout when it fails, so it brings its own html, body, styles and fonts.
 * Next.js loads it with every page, so it stays small and takes nothing from the kit: the button is
 * the kit's primary one written out (global-error.test.tsx keeps the two the same).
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
            className="relative inline-flex h-button min-w-24 shrink-0 items-center justify-center gap-2 rounded-pill bg-primary px-6 font-body text-body font-semibold whitespace-nowrap text-on-primary transition-[background-color,box-shadow,transform,opacity] duration-(--abar-duration-fast) ease-move select-none hover:bg-primary-hover focus-visible:focus-ring active:scale-98 large-text:shrink"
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

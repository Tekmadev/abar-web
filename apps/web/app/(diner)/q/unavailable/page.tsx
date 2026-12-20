import { t } from '@tekmadev/abar-shared/copy';
import { RefreshCw } from 'lucide-react';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { retryPath } from '@/lib/restaurants/qr';

export const metadata: Metadata = {
  title: t('app.restaurant.loadError'),
  robots: { index: false },
};

/**
 * A QR code could not be looked up (the server did not answer). Not a valid code itself:
 * codes never use the letters I, L, O or U, so `/q/unavailable` is never someone's table.
 */
export default function QrUnavailablePage({ searchParams }: PageProps<'/q/unavailable'>) {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-phone flex-col justify-center px-screen"
    >
      <EmptyState
        headingLevel="h1"
        icon={<RefreshCw />}
        title={t('app.restaurant.loadError')}
        action={
          <Suspense fallback={null}>
            <RetryLink searchParams={searchParams} />
          </Suspense>
        }
      />
    </main>
  );
}

async function RetryLink({ searchParams }: Pick<PageProps<'/q/unavailable'>, 'searchParams'>) {
  const href = retryPath((await searchParams).code);
  if (href === null) return null;
  return (
    <Button asChild>
      <a href={href}>{t('common.retry')}</a>
    </Button>
  );
}

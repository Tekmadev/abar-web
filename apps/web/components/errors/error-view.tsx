'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

/** What a page shows when it fails to render, with a way to try again. */
export function ErrorView({ retry }: { retry: () => void }) {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-phone flex-col justify-center px-screen"
    >
      <EmptyState
        headingLevel="h1"
        icon={<RefreshCw />}
        title={t('errors.generic')}
        action={
          <Button
            onClick={() => {
              retry();
            }}
          >
            {t('common.retry')}
          </Button>
        }
      />
    </main>
  );
}

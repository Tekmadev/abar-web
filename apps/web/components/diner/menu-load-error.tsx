'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

/** The menu could not be loaded (Supabase down, a timeout): say so and offer to try again. */
export function MenuLoadError() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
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
          <Button
            loading={pending}
            onClick={() => {
              startTransition(() => {
                router.refresh();
              });
            }}
          >
            {t('common.retry')}
          </Button>
        }
      />
    </main>
  );
}

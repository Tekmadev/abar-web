'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { Button } from '@/components/ui/button';

/** Asks the server for this page again. */
export function RefreshButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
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
  );
}

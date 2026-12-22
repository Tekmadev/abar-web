'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { RefreshCw } from 'lucide-react';

import { MessagePage } from '@/components/errors/message-page';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

/** What a page shows when it fails to render, with a way to try again. */
export function ErrorView({ retry }: { retry: () => void }) {
  return (
    <MessagePage>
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
    </MessagePage>
  );
}

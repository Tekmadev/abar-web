import { t } from '@tekmadev/abar-shared/copy';
import { SearchX } from 'lucide-react';
import type { Metadata } from 'next';

import { MessagePage } from '@/components/errors/message-page';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: t('errors.notFound') };

export default function NotFound() {
  return (
    <MessagePage>
      <EmptyState
        headingLevel="h1"
        icon={<SearchX />}
        title={t('errors.notFound')}
        body={t('errors.notFoundHint')}
        action={
          <Button asChild variant="secondary">
            {/* Each area (abar.food, the dashboard, the Orders screen) has its own first page. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- every page loads this one's scripts, so `Link` would cost them all 3 KB */}
            <a href="/">{t('errors.toStart')}</a>
          </Button>
        }
      />
    </MessagePage>
  );
}

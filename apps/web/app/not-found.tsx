import { t } from '@tekmadev/abar-shared/copy';
import { SearchX } from 'lucide-react';
import type { Metadata } from 'next';

import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: t('errors.notFound') };

export default function NotFound() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-phone flex-col justify-center px-screen"
    >
      <EmptyState
        headingLevel="h1"
        icon={<SearchX />}
        title={t('errors.notFound')}
        body={t('errors.notFoundHint')}
      />
    </main>
  );
}

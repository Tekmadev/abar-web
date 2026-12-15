import { t } from '@tekmadev/abar-shared/copy';
import { SearchX } from 'lucide-react';

import { EmptyState } from '@/components/ui/empty-state';

/** An unknown restaurant, or one that is not open on Abar yet. */
export default function RestaurantNotFound() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-phone flex-col justify-center px-screen"
    >
      <EmptyState
        headingLevel="h1"
        icon={<SearchX />}
        title={t('app.restaurant.notFoundTitle')}
        body={t('app.restaurant.notFoundBody')}
      />
    </main>
  );
}

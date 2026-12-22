import { t } from '@tekmadev/abar-shared/copy';
import { SearchX } from 'lucide-react';

import { MessagePage } from '@/components/errors/message-page';
import { EmptyState } from '@/components/ui/empty-state';

/** An unknown restaurant, or one that is not open on Abar yet. */
export default function RestaurantNotFound() {
  return (
    <MessagePage>
      <EmptyState
        headingLevel="h1"
        icon={<SearchX />}
        title={t('app.restaurant.notFoundTitle')}
        body={t('app.restaurant.notFoundBody')}
      />
    </MessagePage>
  );
}

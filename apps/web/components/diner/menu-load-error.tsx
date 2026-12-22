import { t } from '@tekmadev/abar-shared/copy';
import { RefreshCw } from 'lucide-react';

import { MessagePage } from '@/components/errors/message-page';
import { RefreshButton } from '@/components/errors/refresh-button';
import { EmptyState } from '@/components/ui/empty-state';

/**
 * The menu, or another page, could not be loaded (Supabase down, a timeout): say so and offer to
 * try again. `title` says what did not load; the menu by default.
 */
export function MenuLoadError({ title = t('app.restaurant.loadError') }: { title?: string }) {
  return (
    <MessagePage>
      <EmptyState headingLevel="h1" icon={<RefreshCw />} title={title} action={<RefreshButton />} />
    </MessagePage>
  );
}

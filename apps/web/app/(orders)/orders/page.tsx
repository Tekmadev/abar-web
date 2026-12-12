import { t } from '@tekmadev/abar-shared/copy';
import type { Metadata } from 'next';

import { AbarLogo } from '@/components/brand/abar-logo';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = { title: t('areas.orders.title') };

/** Placeholder for the Orders screen and staff redeem (D1 to D3), served on orders.abar.food. */
export default function OrdersPage() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-center gap-6 px-6 py-12"
    >
      <AbarLogo priority />
      <Card padding="lg" className="flex flex-col gap-2">
        <h1 className="font-heading text-h1 text-ink">{t('areas.orders.title')}</h1>
        <p className="text-body text-muted">{t('areas.orders.comingSoon')}</p>
      </Card>
    </main>
  );
}

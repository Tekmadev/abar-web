import { t } from '@tekmadev/abar-shared/copy';
import type { Metadata } from 'next';

import { AbarLogo } from '@/components/brand/abar-logo';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = { title: t('areas.dashboard.title') };

/** Placeholder for the owner dashboard (C1 to C10), served on dashboard.abar.food. */
export default function DashboardPage() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 px-6 py-12"
    >
      <AbarLogo priority />
      <Card padding="lg" className="flex flex-col gap-2">
        <h1 className="font-heading text-h1 text-ink">{t('areas.dashboard.title')}</h1>
        <p className="text-body text-muted">{t('areas.dashboard.comingSoon')}</p>
      </Card>
    </main>
  );
}

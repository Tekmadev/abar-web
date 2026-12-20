import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { SettingsArea } from '@/components/dashboard/settings-area';

export const metadata: Metadata = {
  title: tStaff('settingsPage.title'),
  robots: { index: false, follow: false },
};

/** C10: a restaurant's settings (dashboard.abar.food/settings). */
export default function SettingsPage({ searchParams }: PageProps<'/dashboard/settings'>) {
  return (
    <Suspense
      fallback={
        <main id="main" className="flex min-h-dvh items-center justify-center">
          <BrandLoader />
        </main>
      }
    >
      <SettingsArea searchParams={searchParams} />
    </Suspense>
  );
}

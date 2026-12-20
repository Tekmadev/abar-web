import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { HomeArea } from '@/components/dashboard/home-area';

export const metadata: Metadata = {
  title: tStaff('dashboard.title'),
  robots: { index: false, follow: false },
};

/** C3: the dashboard's own address (dashboard.abar.food), how the restaurant is doing. */
export default function DashboardPage({ searchParams }: PageProps<'/dashboard'>) {
  return (
    <Suspense
      fallback={
        <main id="main" className="flex min-h-dvh items-center justify-center">
          <BrandLoader />
        </main>
      }
    >
      <HomeArea searchParams={searchParams} />
    </Suspense>
  );
}

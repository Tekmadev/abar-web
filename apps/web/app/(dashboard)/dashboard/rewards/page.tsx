import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { RewardsArea } from '@/components/dashboard/rewards-area';

export const metadata: Metadata = {
  title: tStaff('rewardsPage.title'),
  robots: { index: false, follow: false },
};

/** C5, its first part: what guests can get for their points (dashboard.abar.food/rewards). */
export default function RewardsPage({ searchParams }: PageProps<'/dashboard/rewards'>) {
  return (
    <Suspense
      fallback={
        <main id="main" className="flex min-h-dvh items-center justify-center">
          <BrandLoader />
        </main>
      }
    >
      <RewardsArea searchParams={searchParams} />
    </Suspense>
  );
}

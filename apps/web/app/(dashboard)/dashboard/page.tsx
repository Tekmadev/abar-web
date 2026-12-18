import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { StaffArea } from '@/components/dashboard/staff-area';

export const metadata: Metadata = {
  title: tStaff('dashboard.title'),
  robots: { index: false, follow: false },
};

/** The dashboard's own address (dashboard.abar.food). Until it has a home page (C1) it opens on
 * the one page there is, Staff. */
export default function DashboardPage({ searchParams }: PageProps<'/dashboard'>) {
  return (
    <Suspense
      fallback={
        <main id="main" className="flex min-h-dvh items-center justify-center">
          <BrandLoader />
        </main>
      }
    >
      <StaffArea searchParams={searchParams} />
    </Suspense>
  );
}

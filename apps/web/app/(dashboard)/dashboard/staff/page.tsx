import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { StaffArea } from '@/components/dashboard/staff-area';

export const metadata: Metadata = {
  title: tStaff('staffPage.title'),
  robots: { index: false, follow: false },
};

/** C6: staff, their PINs and what they redeemed (dashboard.abar.food/staff). */
export default function StaffPage({ searchParams }: PageProps<'/dashboard/staff'>) {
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

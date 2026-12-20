import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { SetupArea } from '@/components/dashboard/setup-area';

export const metadata: Metadata = {
  title: tStaff('setup.titleNew'),
  robots: { index: false, follow: false },
};

/** C1: a new restaurant's details, logo and colors (dashboard.abar.food/setup). */
export default function SetupPage({ searchParams }: PageProps<'/dashboard/setup'>) {
  return (
    <Suspense
      fallback={
        <main id="main" className="flex min-h-dvh items-center justify-center">
          <BrandLoader />
        </main>
      }
    >
      <SetupArea searchParams={searchParams} />
    </Suspense>
  );
}

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { CodesArea } from '@/components/dashboard/codes-area';

export const metadata: Metadata = {
  title: tStaff('codesPage.title'),
  robots: { index: false, follow: false },
};

/** C4: the tables with their QR codes, and the cards to print (dashboard.abar.food/codes). */
export default function CodesPage({ searchParams }: PageProps<'/dashboard/codes'>) {
  return (
    <Suspense
      fallback={
        <main id="main" className="flex min-h-dvh items-center justify-center">
          <BrandLoader />
        </main>
      }
    >
      <CodesArea searchParams={searchParams} />
    </Suspense>
  );
}

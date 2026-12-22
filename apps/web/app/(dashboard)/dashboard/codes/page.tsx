import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { CodesArea } from '@/components/dashboard/codes-area';
import { DashboardLoading } from '@/components/dashboard/dashboard-frame';

export const metadata: Metadata = {
  title: tStaff('codesPage.title'),
  robots: { index: false, follow: false },
};

/** C4: the tables with their QR codes, and the cards to print (dashboard.abar.food/codes). */
export default function CodesPage({ searchParams }: PageProps<'/dashboard/codes'>) {
  return (
    <Suspense fallback={<DashboardLoading current="codes" title={tStaff('codesPage.title')} />}>
      <CodesArea searchParams={searchParams} />
    </Suspense>
  );
}

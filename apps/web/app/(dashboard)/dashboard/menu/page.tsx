import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { DashboardLoading } from '@/components/dashboard/dashboard-frame';
import { MenusArea } from '@/components/dashboard/menu-area';

export const metadata: Metadata = {
  title: tStaff('menuPage.title'),
  robots: { index: false, follow: false },
};

/** C2: a restaurant's menus (dashboard.abar.food/menu). */
export default function MenusPage({ searchParams }: PageProps<'/dashboard/menu'>) {
  return (
    <Suspense fallback={<DashboardLoading current="menu" title={tStaff('menuPage.title')} />}>
      <MenusArea searchParams={searchParams} />
    </Suspense>
  );
}

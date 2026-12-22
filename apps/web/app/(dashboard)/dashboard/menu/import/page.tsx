import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { DashboardLoading } from '@/components/dashboard/dashboard-frame';
import { MenuImportArea } from '@/components/dashboard/menu-area';

export const metadata: Metadata = {
  title: tStaff('menuImport.title'),
  robots: { index: false, follow: false },
};

/** A server reads a menu after it has answered (`followMenuImportAction`): lib/menu-import/config.ts. */
export const maxDuration = 300;

/** C2: bringing in a menu from files (dashboard.abar.food/menu/import). */
export default function MenuImport({ searchParams }: PageProps<'/dashboard/menu/import'>) {
  return (
    <Suspense fallback={<DashboardLoading current="menu" />}>
      <MenuImportArea searchParams={searchParams} />
    </Suspense>
  );
}

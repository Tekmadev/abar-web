import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { MenusArea } from '@/components/dashboard/menu-area';

export const metadata: Metadata = {
  title: tStaff('menuPage.title'),
  robots: { index: false, follow: false },
};

/** C2: a restaurant's menus (dashboard.abar.food/menu). */
export default function MenusPage({ searchParams }: PageProps<'/dashboard/menu'>) {
  return (
    <Suspense
      fallback={
        <main id="main" className="flex min-h-dvh items-center justify-center">
          <BrandLoader />
        </main>
      }
    >
      <MenusArea searchParams={searchParams} />
    </Suspense>
  );
}

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { MenuEditorArea } from '@/components/dashboard/menu-area';

export const metadata: Metadata = {
  title: tStaff('menuPage.title'),
  robots: { index: false, follow: false },
};

/** C2: one menu, to edit (dashboard.abar.food/menu/<id>). */
export default function MenuPage({ params, searchParams }: PageProps<'/dashboard/menu/[menu]'>) {
  return (
    <Suspense
      fallback={
        <main id="main" className="flex min-h-dvh items-center justify-center">
          <BrandLoader />
        </main>
      }
    >
      <MenuEditorArea params={params} searchParams={searchParams} />
    </Suspense>
  );
}

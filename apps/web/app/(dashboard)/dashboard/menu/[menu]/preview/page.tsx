import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { MenuPreviewArea } from '@/components/dashboard/menu-area';

export const metadata: Metadata = {
  title: tStaff('menuPage.title'),
  robots: { index: false, follow: false },
};

/** C2: a menu as guests see it, before or after it is published. */
export default function MenuPreviewPage({
  params,
  searchParams,
}: PageProps<'/dashboard/menu/[menu]/preview'>) {
  return (
    <Suspense
      fallback={
        <main id="main" className="flex min-h-dvh items-center justify-center">
          <BrandLoader />
        </main>
      }
    >
      <MenuPreviewArea params={params} searchParams={searchParams} />
    </Suspense>
  );
}

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoadingScreen } from '@/components/brand/loading-screen';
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
    <Suspense fallback={<LoadingScreen />}>
      <MenuPreviewArea params={params} searchParams={searchParams} />
    </Suspense>
  );
}

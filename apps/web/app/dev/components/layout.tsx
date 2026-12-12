import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { isDevPagesEnabled } from '@/lib/dev-pages';
import { serverEnv } from '@/lib/env/server';

export const metadata: Metadata = {
  title: 'Components',
  robots: { index: false, follow: false },
};

/** Dev-only pages: never on the production site. */
export default function DevLayout({ children }: LayoutProps<'/dev/components'>) {
  if (
    !isDevPagesEnabled({
      vercelEnv: serverEnv.VERCEL_ENV,
      nodeEnv: serverEnv.NODE_ENV,
      flag: serverEnv.ABAR_ENABLE_DEV_PAGES,
    })
  ) {
    notFound();
  }
  return children;
}

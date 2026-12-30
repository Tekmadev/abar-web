import { t } from '@tekmadev/abar-shared/copy';
import type { Metadata } from 'next';

import { AbarLogo } from '@/components/brand/abar-logo';
import { SiteStructuredData } from '@/components/search/site-structured-data';

export const metadata: Metadata = { alternates: { canonical: '/' } };

export default function HomePage() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-phone flex-col justify-center gap-4 px-screen py-12"
    >
      <SiteStructuredData />
      <AbarLogo priority />
      <h1 className="font-heading text-display text-ink">{t('areas.home.title')}</h1>
      <p className="text-body text-muted">{t('areas.home.body')}</p>
    </main>
  );
}

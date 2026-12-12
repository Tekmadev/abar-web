import { t } from '@tekmadev/abar-shared/copy';
import type { Metadata } from 'next';

import { AbarMark } from '@/components/brand/abar-mark';
import { ClocheArt } from '@/components/brand/cloche-art';

const title = `${t('brand.name')} · ${t('launch.metaTitle')}`;

export const metadata: Metadata = {
  title: t('launch.metaTitle'),
  description: t('brand.tagline'),
  openGraph: {
    title,
    description: t('brand.tagline'),
    siteName: t('brand.name'),
    type: 'website',
  },
};

/**
 * What abar.food shows before launch (lib/routing/prelaunch.ts sends visitors here).
 * Static and script-free apart from the shared layout.
 */
export default function OpeningSoonPage() {
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 -right-32 -z-10 size-96 rounded-full bg-brand-soft opacity-80 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-48 -left-40 -z-10 size-96 rounded-full bg-brand-soft opacity-60 blur-3xl"
      />

      <header className="mx-auto w-full max-w-5xl px-screen pt-8">
        <AbarMark />
      </header>

      <main
        id="main"
        className="mx-auto grid w-full max-w-5xl flex-1 content-center items-center gap-10 px-screen py-10 md:grid-cols-2 md:gap-16"
      >
        <ClocheArt className="mx-auto w-3/5 max-w-xs md:order-2 md:w-full md:max-w-sm" />
        <div className="flex flex-col gap-5 md:order-1">
          <p className="w-fit rounded-pill bg-surface px-3 py-1 text-small font-semibold text-brand ring-line">
            {t('launch.badge')}
          </p>
          <h1 className="font-heading text-display text-ink">{t('launch.title')}</h1>
          <p className="text-body text-ink">{t('launch.body')}</p>
          <p className="text-body text-muted">{t('launch.forRestaurants')}</p>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-screen pb-8">
        <div className="flex items-center gap-4 rounded-card bg-surface p-5 shadow-float md:w-fit md:pr-8">
          <span lang="bn" className="shrink-0 font-heading text-h1 text-brand">
            {t('brand.nativeName')}
          </span>
          <p className="text-small text-muted">
            {t('brand.meaning')} {t('launch.signoff')}
          </p>
        </div>
      </footer>
    </div>
  );
}

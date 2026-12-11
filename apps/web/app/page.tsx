import { t } from '@tekmadev/abar-shared/copy';

import { AbarMark } from '@/components/brand/abar-mark';

export default function HomePage() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-phone flex-col justify-center gap-4 px-screen py-12"
    >
      <AbarMark />
      <h1 className="font-heading text-display text-ink">{t('areas.home.title')}</h1>
      <p className="text-body text-muted">{t('areas.home.body')}</p>
      <p className="text-small text-muted">{t('brand.meaning')}</p>
    </main>
  );
}

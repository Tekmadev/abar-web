import { t } from '@tekmadev/abar-shared/copy';
import type { Metadata } from 'next';

import { AbarLogo } from '@/components/brand/abar-logo';
import { TableSunArt } from '@/components/brand/table-sun-art';
import { GetAppButton } from '@/components/welcome/get-app-button';
import { brandOgImage } from '@/lib/brand/metadata';
import { groupAppSoonText } from '@/lib/welcome/text';

const title = t('groupLink.title');
const description = t('groupLink.description');

export const metadata: Metadata = {
  title: t('groupLink.metaTitle'),
  description,
  robots: { index: false },
  // What a chat shows under the host's message.
  openGraph: {
    title,
    description,
    siteName: t('brand.name'),
    type: 'website',
    images: [brandOgImage],
  },
};

/**
 * The host's link to a group order (`/g/<code>`), for a phone that did not open it in the app:
 * the app is missing, or too old to know these links. Groups are in the app only. The page is
 * the same for every code and never looks one up, so it says nothing about a group, not even
 * whether there is one.
 */
export default function GroupLinkPage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-phone flex-col px-screen">
      <main id="main" className="flex flex-1 flex-col justify-center gap-6 py-8">
        {/* The table is set, everyone arrives, and your seat comes last. */}
        <TableSunArt className="mx-auto w-1/2" />
        <div className="flex flex-col gap-3">
          <h1 className="font-heading text-h1 text-balance text-ink">{title}</h1>
          <p className="text-body text-pretty text-ink">{t('groupLink.body')}</p>
        </div>
        <GetAppButton place="group" text={t('groupLink.cta')} soon={groupAppSoonText()} />
        <ul className="flex flex-col gap-3 text-small text-pretty text-muted">
          <li>{t('groupLink.update')}</li>
          <li>{t('groupLink.alone')}</li>
        </ul>
      </main>
      {/* At the foot, away from the large table: the logo has the same mark. */}
      <footer className="border-t border-line py-6">
        <AbarLogo size="sm" />
      </footer>
    </div>
  );
}

import { t } from '@tekmadev/abar-shared/copy';
import { tLaunch } from '@tekmadev/abar-shared/copy/launch';
import type { Metadata } from 'next';

import { OpeningSoonView } from '@/components/launch/opening-soon-view';
import { SiteStructuredData } from '@/components/search/site-structured-data';
import { brandOgImage } from '@/lib/brand/metadata';
import { leadFormSetup } from '@/lib/leads/config';
import { siteCopyright } from '@/lib/legal/copyright';
import { legalPagesPublished } from '@/lib/legal/page-view';

const title = `${t('brand.name')} · ${tLaunch('metaTitle')}`;

export const metadata: Metadata = {
  title: { absolute: title },
  description: tLaunch('metaDescription'),
  // The page's address is `/` (proxy.ts rewrites it): search engines keep that one of the two.
  alternates: { canonical: '/' },
  openGraph: {
    title,
    description: tLaunch('metaDescription'),
    url: '/',
    siteName: t('brand.name'),
    type: 'website',
    images: [brandOgImage],
  },
};

/**
 * What abar.food shows before launch (lib/routing/prelaunch.ts sends visitors here).
 * Static. Script-free apart from the shared layout, unless the restaurant pre-sign-up form
 * is switched on (ABAR_LEAD_FORM, read at build time). It links to /privacy and /terms
 * wherever this build publishes them. No Bengali text for now (Shajeed).
 */
export default function OpeningSoonPage() {
  return (
    <>
      <SiteStructuredData />
      <OpeningSoonView
        leadForm={leadFormSetup()}
        legalLinks={legalPagesPublished()}
        copyright={siteCopyright()}
      />
    </>
  );
}

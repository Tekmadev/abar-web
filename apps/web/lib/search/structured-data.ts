import { t } from '@tekmadev/abar-shared/copy';
import { tLaunch } from '@tekmadev/abar-shared/copy/launch';
import { ABAR_INSTAGRAM_URL } from '@tekmadev/abar-shared/rules';

import { MANIFEST_ICONS } from '@/lib/brand/assets';

import { siteUrl } from './site';

/**
 * Who is behind abar.food, for search engines (schema.org): the site's name, which Google shows
 * above its results, and Abar with what it is, its logo and its Instagram account. It names Abar,
 * never the company behind it, whose name appears only where the law asks for it. Read on the
 * server only: the words are the opening-soon page's.
 */
export function siteStructuredData() {
  const home = siteUrl('/');
  const organization = `${home}#organization`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${home}#website`,
        name: t('brand.name'),
        // What Google may show when it is not sure of the name.
        alternateName: new URL(home).host,
        url: home,
        inLanguage: 'en',
        publisher: { '@id': organization },
      },
      {
        '@type': 'Organization',
        '@id': organization,
        name: t('brand.name'),
        url: home,
        logo: siteUrl(MANIFEST_ICONS.any512.src),
        description: tLaunch('about.body'),
        areaServed: { '@type': 'Country', name: 'Canada' },
        sameAs: [ABAR_INSTAGRAM_URL],
      },
    ],
  };
}

/** JSON for a `<script>`: without `<`, nothing in it can end the script early. */
export function scriptJson(data: object): string {
  return JSON.stringify(data).replaceAll('<', String.raw`\u003c`);
}

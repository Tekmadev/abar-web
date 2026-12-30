import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { t } from '@tekmadev/abar-shared/copy';
import { tLaunch } from '@tekmadev/abar-shared/copy/launch';
import { ABAR_INSTAGRAM_URL } from '@tekmadev/abar-shared/rules';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const legalPagesPublished = vi.fn(() => true);
vi.mock('@/lib/legal/page-view', () => ({ legalPagesPublished }));

const { default: robots } = await import('@/app/robots');
const { default: sitemap } = await import('@/app/sitemap');
const { scriptJson, siteStructuredData } = await import('./structured-data');

const APP = path.resolve(import.meta.dirname, '../../app');

beforeEach(() => {
  legalPagesPublished.mockReturnValue(true);
});

describe('robots.txt', () => {
  it('lets search engines read the site and names the sitemap, and no page to stay out of', () => {
    expect(robots()).toEqual({
      rules: { userAgent: '*', allow: '/' },
      sitemap: 'https://abar.food/sitemap.xml',
    });
  });
});

describe('the sitemap', () => {
  it('names the home page and the legal pages', () => {
    expect(sitemap()).toEqual([
      { url: 'https://abar.food/' },
      { url: 'https://abar.food/privacy' },
      { url: 'https://abar.food/terms' },
    ]);
  });

  it('leaves the legal pages out while they are not published', () => {
    legalPagesPublished.mockReturnValue(false);
    expect(sitemap()).toEqual([{ url: 'https://abar.food/' }]);
  });
});

describe('what search engines read about Abar', () => {
  it('names the site and the organization Abar, each once', () => {
    const [site, organization] = siteStructuredData()['@graph'];
    expect(site).toMatchObject({
      '@type': 'WebSite',
      name: t('brand.name'),
      alternateName: 'abar.food',
      url: 'https://abar.food/',
    });
    expect(organization).toMatchObject({
      '@type': 'Organization',
      name: t('brand.name'),
      url: 'https://abar.food/',
      logo: 'https://abar.food/brand/icon-512.png',
      description: tLaunch('about.body'),
      sameAs: [ABAR_INSTAGRAM_URL],
    });
    expect(site?.publisher).toEqual({ '@id': organization?.['@id'] });
  });

  it('cannot end the script it is written in', () => {
    const json = scriptJson({ name: '</script><script>alert(1)</script>' });
    expect(json).not.toContain('<');
    expect(JSON.parse(json)).toEqual({ name: '</script><script>alert(1)</script>' });
  });
});

describe('every page', () => {
  /** The pages search engines may show. Anything else says `robots: { index: false }`. */
  const FOR_SEARCH_ENGINES = [
    '(diner)/r/[slug]/page.tsx',
    'delete-account/page.tsx',
    'opening-soon/page.tsx',
    'page.tsx',
    'privacy/page.tsx',
    'terms/page.tsx',
  ];

  const pages = readdirSync(APP, { recursive: true, encoding: 'utf8' }).filter(
    // The dev pages get theirs from their layout, and are not on the public site.
    (file) => path.basename(file) === 'page.tsx' && !file.startsWith('dev/'),
  );
  const source = (file: string) => readFileSync(path.join(APP, file), 'utf8');

  it('is either for search engines or says it is not', () => {
    const open = pages.filter((file) => !source(file).includes('robots: { index: false'));
    expect(open.sort()).toEqual(FOR_SEARCH_ENGINES);
  });

  it('for search engines names its one address', () => {
    for (const file of FOR_SEARCH_ENGINES) {
      expect(source(file), file).toMatch(/alternates: \{ canonical: /);
    }
  });

  it('for developers is kept out by the layout', () => {
    expect(source('dev/layout.tsx')).toMatch(/robots: \{ index: false/);
  });
});

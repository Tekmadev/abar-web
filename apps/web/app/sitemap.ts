import type { MetadataRoute } from 'next';

import { searchPaths, siteUrl } from '@/lib/search/site';

/** The pages for search engines (served at /sitemap.xml, named in robots.txt). */
export default function sitemap(): MetadataRoute.Sitemap {
  return searchPaths().map((path) => ({ url: siteUrl(path) }));
}

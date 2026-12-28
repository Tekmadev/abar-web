import type { MetadataRoute } from 'next';

import { siteUrl } from '@/lib/search/site';

/**
 * robots.txt: search engines may read every page. A page that should stay out of their results
 * says so itself with `noindex`, which they only see when they may read it, and this file names
 * none of them, since anyone can open it.
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/' }, sitemap: siteUrl('/sitemap.xml') };
}

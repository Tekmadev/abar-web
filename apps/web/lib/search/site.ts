import { publicEnv } from '@/lib/env/public';
import { legalPagesPublished } from '@/lib/legal/page-view';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/routing/prelaunch';

/** The public address of a path, also on previews: search engines only ever hear of abar.food. */
export function siteUrl(path: `/${string}`): string {
  return new URL(path, `https://${publicEnv.NEXT_PUBLIC_ROOT_DOMAIN}`).href;
}

/**
 * The pages the sitemap names: the home page, and the legal pages where this build publishes them.
 * A page that is not for search engines says so itself (`robots: { index: false }`), and is never
 * named here or in robots.txt, which anyone can read.
 */
export function searchPaths(): `/${string}`[] {
  return legalPagesPublished() ? ['/', PRIVACY_PATH, TERMS_PATH] : ['/'];
}

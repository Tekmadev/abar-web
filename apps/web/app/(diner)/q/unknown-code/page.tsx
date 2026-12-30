import { t } from '@tekmadev/abar-shared/copy';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

// Next.js takes the title from the page, also when the page is not found.
export const metadata: Metadata = {
  title: t('app.restaurant.notFoundTitle'),
  robots: { index: false },
};

/**
 * Where `/q/<code>` sends a code that is not in use: a route handler cannot draw the not-found
 * page itself, so it redirects here, and this page answers 404 with that page.
 */
export default function UnknownCode() {
  notFound();
}

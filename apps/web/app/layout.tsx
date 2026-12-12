import './globals.css';

import { t } from '@tekmadev/abar-shared/copy';
import { colors } from '@tekmadev/abar-shared/tokens';
import type { Metadata, Viewport } from 'next';

import { brandOgImage } from '@/lib/brand/metadata';
import { publicEnv } from '@/lib/env/public';
import { fontVariables } from '@/lib/fonts';

import { Providers } from './providers';

export const metadata: Metadata = {
  // Social images and links resolve against the public site, also on previews.
  metadataBase: new URL(`https://${publicEnv.NEXT_PUBLIC_ROOT_DOMAIN}`),
  title: { default: t('brand.name'), template: `%s · ${t('brand.name')}` },
  description: t('brand.tagline'),
  applicationName: t('brand.name'),
  formatDetection: { telephone: false },
  openGraph: { siteName: t('brand.name'), type: 'website', images: [brandOgImage] },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: colors.bg,
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="min-h-dvh">
        <a
          href="#main"
          className="sr-only z-50 rounded-pill bg-ink px-4 py-3 text-small font-semibold text-surface focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          {t('a11y.skipToContent')}
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

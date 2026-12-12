import './globals.css';

import { t } from '@tekmadev/abar-shared/copy';
import { colors } from '@tekmadev/abar-shared/tokens';
import type { Metadata, Viewport } from 'next';

import { fontVariables } from '@/lib/fonts';

import { Providers } from './providers';

export const metadata: Metadata = {
  title: { default: t('brand.name'), template: `%s · ${t('brand.name')}` },
  description: t('brand.tagline'),
  applicationName: t('brand.name'),
  formatDetection: { telephone: false },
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

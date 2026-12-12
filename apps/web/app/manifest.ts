import { t } from '@tekmadev/abar-shared/copy';
import { colors } from '@tekmadev/abar-shared/tokens';
import type { MetadataRoute } from 'next';

import { MANIFEST_ICONS } from '@/lib/brand/assets';

const icon = ({ src, width, height }: { src: string; width: number; height: number }) => ({
  src,
  sizes: `${String(width)}x${String(height)}`,
  type: 'image/png',
});

/** Web app manifest with the brand kit's home screen icons (served at /manifest.webmanifest). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: t('brand.name'),
    short_name: t('brand.name'),
    description: t('brand.tagline'),
    start_url: '/',
    display: 'standalone',
    background_color: colors.brand,
    theme_color: colors.brand,
    icons: [
      icon(MANIFEST_ICONS.any192),
      icon(MANIFEST_ICONS.any512),
      { ...icon(MANIFEST_ICONS.maskable512), purpose: 'maskable' },
    ],
  };
}

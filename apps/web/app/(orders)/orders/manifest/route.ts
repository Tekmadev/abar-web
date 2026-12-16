import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { colors } from '@tekmadev/abar-shared/tokens';
import type { MetadataRoute } from 'next';
import type { NextRequest } from 'next/server';

import { MANIFEST_ICONS } from '@/lib/brand/assets';
import { publicEnv } from '@/lib/env/public';
import { areaBasePath } from '@/lib/routing/areas';

const icon = ({ src, width, height }: { src: string; width: number; height: number }) => ({
  src,
  sizes: `${String(width)}x${String(height)}`,
  type: 'image/png',
});

/** The Orders screen's own manifest: added to a tablet's home screen, it opens full screen, landscape. */
export function ordersManifest(basePath: string): MetadataRoute.Manifest {
  const start = basePath === '' ? '/' : basePath;
  return {
    id: start,
    name: tStaff('ordersScreen.appName', { brand: t('brand.name') }),
    short_name: t('areas.orders.title'),
    start_url: start,
    scope: start,
    display: 'standalone',
    orientation: 'landscape',
    background_color: colors.brand,
    theme_color: colors.brand,
    icons: [
      icon(MANIFEST_ICONS.any192),
      icon(MANIFEST_ICONS.any512),
      { ...icon(MANIFEST_ICONS.maskable512), purpose: 'maskable' },
    ],
  };
}

/**
 * Served at /orders/manifest (and at /manifest on orders.abar.food). Where the screen lives
 * depends on the host: the root of the orders subdomain, or /orders on previews and locally.
 */
export function GET(request: NextRequest): Response {
  const host = request.headers.get('host') ?? request.nextUrl.host;
  const basePath = areaBasePath('orders', host, publicEnv.NEXT_PUBLIC_ROOT_DOMAIN);
  return Response.json(ordersManifest(basePath), {
    headers: { 'content-type': 'application/manifest+json' },
  });
}

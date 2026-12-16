/** @vitest-environment node */
import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

import { GET, ordersManifest } from './route';

vi.mock('@/lib/env/public', () => ({ publicEnv: { NEXT_PUBLIC_ROOT_DOMAIN: 'abar.food' } }));

async function manifestFor(host: string) {
  const request = new NextRequest(`https://${host}/orders/manifest`, { headers: { host } });
  const response = GET(request);
  expect(response.headers.get('content-type')).toBe('application/manifest+json');
  return (await response.json()) as ReturnType<typeof ordersManifest>;
}

describe("the Orders screen's manifest", () => {
  it('opens the screen full screen and in landscape', () => {
    expect(ordersManifest('')).toMatchObject({
      name: 'Abar Orders',
      short_name: 'Orders',
      display: 'standalone',
      orientation: 'landscape',
    });
  });

  it('starts at the root of orders.abar.food', async () => {
    await expect(manifestFor('orders.abar.food')).resolves.toMatchObject({
      start_url: '/',
      scope: '/',
    });
  });

  it('starts at /orders where areas share a host (previews, development)', async () => {
    await expect(manifestFor('abar-web-git-branch.vercel.app')).resolves.toMatchObject({
      start_url: '/orders',
      scope: '/orders',
    });
    await expect(manifestFor('localhost:3000')).resolves.toMatchObject({ start_url: '/orders' });
  });
});

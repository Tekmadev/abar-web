/** @vitest-environment node */
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { config, proxy } from './proxy';

function request(url: string): NextRequest {
  const parsed = new URL(url);
  return new NextRequest(url, { headers: { host: parsed.host } });
}

describe('proxy', () => {
  it('passes local requests through', () => {
    const response = proxy(request('http://localhost:3000/dashboard'));
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('rewrites dashboard host requests into the dashboard route group', () => {
    const response = proxy(request('https://dashboard.abar.food/menu?tab=items'));
    const rewrite = new URL(response.headers.get('x-middleware-rewrite') ?? '');
    expect(rewrite.pathname).toBe('/dashboard/menu');
    expect(rewrite.searchParams.get('tab')).toBe('items');
  });

  it('redirects with 308 and keeps the query string', () => {
    const response = proxy(request('https://abar.food/orders/redeem?code=ABC'));
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('https://orders.abar.food/redeem?code=ABC');
  });
});

describe('proxy before launch', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('shows the opening-soon page on the production site', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const response = proxy(request('https://abar.food/'));
    const rewrite = new URL(response.headers.get('x-middleware-rewrite') ?? '');
    expect(rewrite.pathname).toBe('/opening-soon');
  });

  it('sends other addresses to the home page with a temporary redirect', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const response = proxy(request('https://abar.food/r/bella-casa'));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://abar.food/');
  });

  it('keeps the host and port when redirecting on a local or preview host', () => {
    vi.stubEnv('ABAR_PRELAUNCH', '1');
    const response = proxy(request('http://localhost:3000/dashboard'));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/');
  });

  it('turns off with ABAR_PRELAUNCH=0', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('ABAR_PRELAUNCH', '0');
    const response = proxy(request('https://abar.food/r/bella-casa'));
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('lets the keep-alive cron job through on the production site', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    for (const url of [
      'https://abar.food/api/cron/keep-alive',
      'https://abar-web.vercel.app/api/cron/keep-alive',
    ]) {
      const response = proxy(request(url));
      expect(response.headers.get('x-middleware-next')).toBe('1');
      expect(response.headers.has('location')).toBe(false);
    }
  });

  it('stays off on previews', () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    const response = proxy(request('https://abar-web-git-x.vercel.app/r/bella-casa'));
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });
});

describe('proxy matcher', () => {
  const [pattern] = config.matcher;
  const matches = (pathname: string) => new RegExp(`^${pattern}$`).test(pathname);

  it('never sees the logo, icons, manifest or social image, so they load before launch too', () => {
    for (const path of [
      '/favicon.ico',
      '/icon.svg',
      '/apple-icon.png',
      '/manifest.webmanifest',
      '/brand/abar-logo-horizontal-color.svg',
      '/brand/abar-loader-on-cream.svg',
      '/brand/og-image.png',
    ]) {
      expect(matches(path)).toBe(false);
    }
  });

  it('never sees API routes, so the keep-alive cron job and the health check are not redirected', () => {
    for (const path of ['/api/cron/keep-alive', '/api/health']) {
      expect(matches(path)).toBe(false);
    }
  });

  it('sees pages', () => {
    for (const path of ['/', '/opening-soon', '/r/bella-casa', '/dashboard']) {
      expect(matches(path)).toBe(true);
    }
  });
});

/** @vitest-environment node */
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import { proxy } from './proxy';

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

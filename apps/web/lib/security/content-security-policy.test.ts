import { describe, expect, it } from 'vitest';

import { contentSecurityPolicy, type PolicyOptions } from './content-security-policy';

const options: PolicyOptions = {
  supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co',
  posthogHost: 'https://us.i.posthog.com',
};

function sources(directive: string, changes: Partial<PolicyOptions> = {}): string[] {
  const line = contentSecurityPolicy({ ...options, ...changes })
    .split('; ')
    .find((each) => each.startsWith(`${directive} `));
  return line?.split(' ').slice(1) ?? [];
}

describe('contentSecurityPolicy', () => {
  it('allows no script, frame, form or base from elsewhere', () => {
    expect(sources('default-src')).toEqual(["'self'"]);
    expect(sources('script-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(sources('object-src')).toEqual(["'self'"]);
    expect(sources('frame-src')).toEqual(["'none'"]);
    expect(sources('frame-ancestors')).toEqual(["'none'"]);
    expect(sources('base-uri')).toEqual(["'none'"]);
    expect(sources('form-action')).toEqual(["'self'"]);
  });

  it("lets pages talk to the site's own database, and its live channel", () => {
    expect(sources('connect-src')).toEqual([
      "'self'",
      'https://abcdefghijklmnopqrst.supabase.co',
      'wss://abcdefghijklmnopqrst.supabase.co',
    ]);
    expect(sources('img-src')).toEqual([
      "'self'",
      'blob:',
      'data:',
      'https://abcdefghijklmnopqrst.supabase.co',
    ]);
    expect(sources('connect-src', { supabaseUrl: 'http://127.0.0.1:3199/' })).toEqual([
      "'self'",
      'http://127.0.0.1:3199',
      'ws://127.0.0.1:3199',
    ]);
    expect(sources('connect-src', { supabaseUrl: undefined })).toEqual(["'self'"]);
  });

  it('adds analytics and error reports only where they are set up', () => {
    expect(sources('connect-src', { supabaseUrl: undefined, posthogKey: 'phc_test' })).toEqual([
      "'self'",
      'https://us.i.posthog.com',
      'https://us-assets.i.posthog.com',
    ]);
    expect(
      sources('connect-src', {
        supabaseUrl: undefined,
        posthogKey: 'phc_test',
        posthogHost: 'https://stats.example.test/ingest',
      }),
    ).toEqual(["'self'", 'https://stats.example.test']);
    expect(
      sources('connect-src', {
        supabaseUrl: undefined,
        sentryDsn: 'https://key@o1.ingest.sentry.io/2',
      }),
    ).toEqual(["'self'", 'https://o1.ingest.sentry.io']);
  });

  it('lets Cloudflare check for robots only where that is switched on', () => {
    const cloudflare = 'https://challenges.cloudflare.com';
    expect(sources('script-src', { robotCheck: true })).toContain(cloudflare);
    expect(sources('frame-src', { robotCheck: true })).toEqual([cloudflare]);
    expect(sources('connect-src', { robotCheck: true })).not.toContain(cloudflare);
    expect(sources('script-src')).not.toContain(cloudflare);
  });

  it("allows eval in development, and Vercel's toolbar on previews, and neither on the site", () => {
    expect(sources('script-src', { development: true })).toContain("'unsafe-eval'");
    expect(sources('script-src', { preview: true })).toContain('https://vercel.live');
    expect(sources('frame-src', { preview: true })).toEqual(['https://vercel.live']);
    const site = contentSecurityPolicy(options);
    expect(site).not.toContain('unsafe-eval');
    expect(site).not.toContain('vercel');
  });
});

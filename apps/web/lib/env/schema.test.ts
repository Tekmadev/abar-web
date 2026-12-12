/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { parseEnv, publicEnvSchema, serverEnvSchema } from './schema';

describe('publicEnvSchema', () => {
  it('applies safe defaults when nothing is set', () => {
    const env = parseEnv(publicEnvSchema, {}, 'public');
    expect(env.NEXT_PUBLIC_ROOT_DOMAIN).toBe('abar.food');
    expect(env.NEXT_PUBLIC_POSTHOG_HOST).toBe('https://us.i.posthog.com');
    expect(env.NEXT_PUBLIC_SENTRY_DSN).toBeUndefined();
    expect(env.NEXT_PUBLIC_POSTHOG_KEY).toBeUndefined();
  });

  it('treats empty strings as unset', () => {
    const env = parseEnv(
      publicEnvSchema,
      { NEXT_PUBLIC_SENTRY_DSN: '', NEXT_PUBLIC_POSTHOG_KEY: '   ' },
      'public',
    );
    expect(env.NEXT_PUBLIC_SENTRY_DSN).toBeUndefined();
    expect(env.NEXT_PUBLIC_POSTHOG_KEY).toBeUndefined();
  });

  it('normalises the root domain', () => {
    const env = parseEnv(publicEnvSchema, { NEXT_PUBLIC_ROOT_DOMAIN: ' Abar.Food ' }, 'public');
    expect(env.NEXT_PUBLIC_ROOT_DOMAIN).toBe('abar.food');
  });

  it.each(['https://abar.food', 'abar.food:3000', 'localhost', 'abar', 'abar.food/path'])(
    'rejects %s as a root domain',
    (value) => {
      expect(() => parseEnv(publicEnvSchema, { NEXT_PUBLIC_ROOT_DOMAIN: value }, 'public')).toThrow(
        /NEXT_PUBLIC_ROOT_DOMAIN/,
      );
    },
  );

  it('lists every invalid variable in one error', () => {
    expect(() =>
      parseEnv(
        publicEnvSchema,
        { NEXT_PUBLIC_SENTRY_DSN: 'not a url', NEXT_PUBLIC_VERCEL_ENV: 'staging' },
        'public',
      ),
    ).toThrow(
      /Invalid public environment variables:[\s\S]*NEXT_PUBLIC_SENTRY_DSN[\s\S]*NEXT_PUBLIC_VERCEL_ENV|NEXT_PUBLIC_VERCEL_ENV[\s\S]*NEXT_PUBLIC_SENTRY_DSN/,
    );
  });
});

describe('serverEnvSchema', () => {
  it('turns the dev pages flag into a boolean', () => {
    expect(parseEnv(serverEnvSchema, {}, 'server').ABAR_ENABLE_DEV_PAGES).toBe(false);
    expect(
      parseEnv(serverEnvSchema, { ABAR_ENABLE_DEV_PAGES: '1' }, 'server').ABAR_ENABLE_DEV_PAGES,
    ).toBe(true);
    expect(
      parseEnv(serverEnvSchema, { ABAR_ENABLE_DEV_PAGES: 'true' }, 'server').ABAR_ENABLE_DEV_PAGES,
    ).toBe(true);
    expect(
      parseEnv(serverEnvSchema, { ABAR_ENABLE_DEV_PAGES: '0' }, 'server').ABAR_ENABLE_DEV_PAGES,
    ).toBe(false);
  });

  it('keeps the prelaunch flag unset unless it is given, so the default can follow VERCEL_ENV', () => {
    const prelaunch = (value?: string) =>
      parseEnv(serverEnvSchema, value === undefined ? {} : { ABAR_PRELAUNCH: value }, 'server')
        .ABAR_PRELAUNCH;
    expect(prelaunch()).toBeUndefined();
    expect(prelaunch('')).toBeUndefined();
    expect(prelaunch('1')).toBe(true);
    expect(prelaunch('true')).toBe(true);
    expect(prelaunch('0')).toBe(false);
    expect(prelaunch('false')).toBe(false);
    expect(() => prelaunch('yes')).toThrow(/ABAR_PRELAUNCH/);
  });

  it('rejects unknown Vercel environments', () => {
    expect(() => parseEnv(serverEnvSchema, { VERCEL_ENV: 'staging' }, 'server')).toThrow(
      /VERCEL_ENV/,
    );
  });

  it('reports a root-level problem when the source is not an object', () => {
    expect(() =>
      parseEnv(serverEnvSchema, null as unknown as Record<string, unknown>, 'server'),
    ).toThrow(/\(root\)/);
  });
});

describe('URL variables', () => {
  it('falls back to the default PostHog host when the variable is blank', () => {
    expect(
      parseEnv(publicEnvSchema, { NEXT_PUBLIC_POSTHOG_HOST: '' }, 'public')
        .NEXT_PUBLIC_POSTHOG_HOST,
    ).toBe('https://us.i.posthog.com');
  });

  it('only accepts http and https URLs', () => {
    expect(() =>
      parseEnv(publicEnvSchema, { NEXT_PUBLIC_SUPABASE_URL: 'javascript:alert(1)' }, 'public'),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(
      parseEnv(
        publicEnvSchema,
        { NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co' },
        'public',
      ).NEXT_PUBLIC_SUPABASE_URL,
    ).toBe('https://example.supabase.co');
  });
});

describe('lead form variables', () => {
  const server = (source: Record<string, unknown>) => parseEnv(serverEnvSchema, source, 'server');

  it('leave the form off and every secret unset by default', () => {
    const env = server({});
    expect(env.ABAR_LEAD_FORM).toBe(false);
    expect(env.SUPABASE_SECRET_KEY).toBeUndefined();
    expect(env.ABAR_LEAD_IP_SECRET).toBeUndefined();
    expect(env.CRON_SECRET).toBeUndefined();
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.ABAR_LEAD_NOTIFY_EMAIL).toBeUndefined();
    expect(env.ABAR_EMAIL_FROM).toBeUndefined();
    expect(env.VERCEL).toBe(false);
  });

  it.each([
    ['1', true],
    ['true', true],
    ['0', false],
    ['false', false],
    ['', false],
  ])('ABAR_LEAD_FORM=%s is %s', (value, expected) => {
    expect(server({ ABAR_LEAD_FORM: value }).ABAR_LEAD_FORM).toBe(expected);
  });

  it('refuses a switch value it does not know', () => {
    expect(() => server({ ABAR_LEAD_FORM: 'yes' })).toThrow(/ABAR_LEAD_FORM/);
    expect(() => server({ ABAR_LEGAL_PAGES: 'yes' })).toThrow(/ABAR_LEGAL_PAGES/);
  });

  it.each([
    ['1', true],
    ['true', true],
    ['0', false],
    ['', false],
    [undefined, false],
  ])('ABAR_LEGAL_PAGES=%s is %s, apart from the form switch', (value, expected) => {
    const env = server({ ABAR_LEGAL_PAGES: value });
    expect(env.ABAR_LEGAL_PAGES).toBe(expected);
    expect(env.ABAR_LEAD_FORM).toBe(false);
  });

  it('only takes a Supabase secret key, and never repeats the value in the error', () => {
    expect(server({ SUPABASE_SECRET_KEY: ' sb_secret_example ' }).SUPABASE_SECRET_KEY).toBe(
      'sb_secret_example',
    );
    // A publishable key (or a legacy JWT) must not end up on the server by mistake.
    for (const value of ['sb_publishable_example', 'eyJhbGciOiJIUzI1NiJ9.e30.example']) {
      let message = '';
      try {
        server({ SUPABASE_SECRET_KEY: value });
      } catch (error) {
        message = String(error);
      }
      expect(message).toMatch(/SUPABASE_SECRET_KEY: Must be a Supabase secret key/);
      expect(message).not.toContain(value);
    }
  });

  it('wants an IP secret of at least 32 characters', () => {
    expect(server({ ABAR_LEAD_IP_SECRET: 'x'.repeat(32) }).ABAR_LEAD_IP_SECRET).toHaveLength(32);
    expect(() => server({ ABAR_LEAD_IP_SECRET: 'x'.repeat(31) })).toThrow(
      /ABAR_LEAD_IP_SECRET: Must be at least 32 characters/,
    );
  });

  it('wants a cron secret Vercel can send in a header, and never repeats it in the error', () => {
    const hex = 'a1'.repeat(20);
    expect(server({ CRON_SECRET: hex }).CRON_SECRET).toBe(hex);
    const base64 = `${'Ab9+/'.repeat(8)}==`;
    expect(server({ CRON_SECRET: base64 }).CRON_SECRET).toBe(base64);
    expect(() => server({ CRON_SECRET: 'a'.repeat(31) })).toThrow(
      /CRON_SECRET: Must be at least 32 characters/,
    );
    // A pasted value with a space or line break would make every cron call fail with a 401.
    for (const value of [` ${hex}`, `${hex}\n`, `${hex.slice(0, 20)} ${hex.slice(20)}`]) {
      let message = '';
      try {
        server({ CRON_SECRET: value });
      } catch (error) {
        message = String(error);
      }
      expect(message).toMatch(/CRON_SECRET: Use only letters, digits/);
      expect(message).not.toContain(hex.slice(0, 20));
    }
  });

  it('checks the notification settings', () => {
    const env = server({
      RESEND_API_KEY: 're_example',
      ABAR_LEAD_NOTIFY_EMAIL: 'founder@example.com',
      ABAR_EMAIL_FROM: 'Abar <hello@example.com>',
    });
    expect(env.RESEND_API_KEY).toBe('re_example');
    expect(env.ABAR_LEAD_NOTIFY_EMAIL).toBe('founder@example.com');
    expect(env.ABAR_EMAIL_FROM).toBe('Abar <hello@example.com>');
    expect(server({ ABAR_EMAIL_FROM: 'hello@example.com' }).ABAR_EMAIL_FROM).toBe(
      'hello@example.com',
    );
    expect(() => server({ RESEND_API_KEY: 'example' })).toThrow(/RESEND_API_KEY/);
    expect(() => server({ ABAR_LEAD_NOTIFY_EMAIL: 'founder' })).toThrow(/ABAR_LEAD_NOTIFY_EMAIL/);
    for (const from of ['Abar', 'Abar <hello>', 'hello@example.com <x@example.com>']) {
      expect(() => server({ ABAR_EMAIL_FROM: from }), from).toThrow(/ABAR_EMAIL_FROM/);
    }
  });

  it('knows when it runs on Vercel', () => {
    expect(server({ VERCEL: '1' }).VERCEL).toBe(true);
    expect(server({ VERCEL: '' }).VERCEL).toBe(false);
  });
});

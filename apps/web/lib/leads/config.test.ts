/** @vitest-environment node */
import { leadConsentWording } from '@tekmadev/abar-shared/consent';
import { describe, expect, it } from 'vitest';

import { keepAliveConfig, leadFormSetup, leadFormSetupFor, leadServerConfig } from './config';

const business = {
  legalName: 'Example Company Inc.',
  mailingAddress: '100 Example Street, Toronto, ON',
  contactEmail: 'hello@example.com',
  privacyContact: 'Privacy Officer',
};

describe('leadFormSetup', () => {
  it('is off unless the switch is on', () => {
    expect(leadFormSetup({ ABAR_LEAD_FORM: false }, business)).toBeUndefined();
  });

  it('stays off when business details are missing, even with the switch on', () => {
    expect(
      leadFormSetup({ ABAR_LEAD_FORM: true }, { ...business, legalName: null }),
    ).toBeUndefined();
  });

  it('gives both consent statements, with their versions and hashes, the contact email and the details', () => {
    const setup = {
      consent: {
        invite: leadConsentWording('invite', business),
        news: leadConsentWording('news', business),
      },
      contactEmail: 'hello@example.com',
      business,
    };
    expect(leadFormSetup({ ABAR_LEAD_FORM: true }, business)).toEqual(setup);
    expect(leadFormSetupFor(business)).toEqual(setup);
  });

  it('reads the real environment and business details by default', () => {
    // Tests run with the switch off and the business details empty.
    expect(leadFormSetup()).toBeUndefined();
  });
});

describe('leadServerConfig', () => {
  const server = {
    SUPABASE_SECRET_KEY: 'sb_secret_example',
    ABAR_LEAD_IP_SECRET: 'x'.repeat(32),
    VERCEL: true,
    RESEND_API_KEY: undefined,
    ABAR_EMAIL_FROM: undefined,
    ABAR_LEAD_NOTIFY_EMAIL: undefined,
  };
  const publicVars = { NEXT_PUBLIC_SUPABASE_URL: 'https://exampleprodref.supabase.co' };

  it('needs the URL, the secret key and the IP secret', () => {
    expect(leadServerConfig(server, publicVars)).toEqual({
      supabaseUrl: 'https://exampleprodref.supabase.co',
      secretKey: 'sb_secret_example',
      ipSecret: 'x'.repeat(32),
      trustRealIp: true,
      email: undefined,
    });
    expect(leadServerConfig(server, { NEXT_PUBLIC_SUPABASE_URL: undefined })).toBeUndefined();
    expect(
      leadServerConfig({ ...server, SUPABASE_SECRET_KEY: undefined }, publicVars),
    ).toBeUndefined();
    expect(
      leadServerConfig({ ...server, ABAR_LEAD_IP_SECRET: undefined }, publicVars),
    ).toBeUndefined();
  });

  it('only trusts x-real-ip on Vercel', () => {
    expect(leadServerConfig({ ...server, VERCEL: false }, publicVars)?.trustRealIp).toBe(false);
  });

  it('sets up email when the Resend key and the sender are both there', () => {
    const email = { RESEND_API_KEY: 're_example', ABAR_EMAIL_FROM: 'Abar <hello@example.com>' };
    expect(leadServerConfig({ ...server, ...email }, publicVars)?.email).toEqual({
      apiKey: 're_example',
      from: 'Abar <hello@example.com>',
    });
    expect(
      leadServerConfig({ ...server, ...email, ABAR_EMAIL_FROM: undefined }, publicVars)?.email,
    ).toBeUndefined();
    expect(
      leadServerConfig({ ...server, ...email, RESEND_API_KEY: undefined }, publicVars)?.email,
    ).toBeUndefined();
  });

  it('adds the Abar team copy only when its address is set too', () => {
    const email = {
      RESEND_API_KEY: 're_example',
      ABAR_EMAIL_FROM: 'Abar <hello@example.com>',
      ABAR_LEAD_NOTIFY_EMAIL: 'team@example.com',
    };
    expect(leadServerConfig({ ...server, ...email }, publicVars)?.email).toEqual({
      apiKey: 're_example',
      from: 'Abar <hello@example.com>',
      teamTo: 'team@example.com',
    });
    expect(
      leadServerConfig({ ...server, ABAR_LEAD_NOTIFY_EMAIL: 'team@example.com' }, publicVars)
        ?.email,
    ).toBeUndefined();
  });

  it('reads the real environment by default', () => {
    expect(leadServerConfig()).toBeUndefined();
  });
});

describe('keepAliveConfig', () => {
  const server = {
    ABAR_LEAD_FORM: true,
    ABAR_MENU_CHAT: false,
    ABAR_MENU_IMPORT: false,
    CRON_SECRET: 'c'.repeat(40),
    SUPABASE_SECRET_KEY: 'sb_secret_example',
  };
  const publicVars = { NEXT_PUBLIC_SUPABASE_URL: 'https://exampleprodref.supabase.co' };

  it('follows the form, chat and import switches and carries the cron secret and the store settings', () => {
    expect(keepAliveConfig(server, publicVars)).toEqual({
      enabled: true,
      chatOn: false,
      importOn: false,
      cronSecret: 'c'.repeat(40),
      store: { supabaseUrl: 'https://exampleprodref.supabase.co', secretKey: 'sb_secret_example' },
    });
    expect(keepAliveConfig({ ...server, ABAR_LEAD_FORM: false }, publicVars).enabled).toBe(false);
    expect(
      keepAliveConfig({ ...server, ABAR_LEAD_FORM: false, ABAR_MENU_CHAT: true }, publicVars),
    ).toMatchObject({ enabled: true, chatOn: true });
    expect(
      keepAliveConfig({ ...server, ABAR_LEAD_FORM: false, ABAR_MENU_IMPORT: true }, publicVars),
    ).toMatchObject({ enabled: true, importOn: true });
    expect(keepAliveConfig({ ...server, CRON_SECRET: undefined }, publicVars).cronSecret).toBe(
      undefined,
    );
  });

  it('has no store unless both the URL and the secret key are set', () => {
    expect(keepAliveConfig(server, { NEXT_PUBLIC_SUPABASE_URL: undefined }).store).toBeUndefined();
    expect(
      keepAliveConfig({ ...server, SUPABASE_SECRET_KEY: undefined }, publicVars).store,
    ).toBeUndefined();
  });

  it('reads the real environment by default, where the form is off', () => {
    expect(keepAliveConfig()).toMatchObject({ enabled: false, store: undefined });
  });
});

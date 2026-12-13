/** @vitest-environment node */
import { describe, expect, it, vi } from 'vitest';

import {
  createResendNotifier,
  leadBackupEmail,
  type LeadDetails,
  type LeadNotice,
  leadNotificationEmail,
  LeadNotifyError,
  sendLeadNotification,
} from './notify';

const details: LeadDetails = {
  restaurantName: 'Bella Casa',
  contactName: 'Mary Example',
  email: 'mary@example.com',
  phone: '+14165550182',
  city: 'Toronto',
  locale: 'en',
  sourcePath: '/opening-soon',
  invite: { version: 'invite-v2', sha256: 'a'.repeat(64) },
  news: { version: 'news-v4', sha256: 'b'.repeat(64) },
  accepted: { terms: 'terms-2026-12', privacy: 'privacy-2026-12' },
  attribution: {
    utmSource: 'instagram',
    utmCampaign: 'spring launch',
    referrerHost: 'l.instagram.com',
    deviceClass: 'phone',
    browserLanguage: 'fr-ca',
  },
  submittedAt: '2026-12-12T16:20:01.000Z',
};

const lead: LeadNotice = { ...details, leadId: '6f1c2a54-3b1e-4c1f-9d2a-1b2c3d4e5f60' };

const minimal: LeadDetails = {
  ...details,
  phone: undefined,
  city: undefined,
  news: undefined,
  attribution: {},
};

/**
 * Every line the person gave, with the consent proof and the versions of the terms and the
 * privacy notice they accepted, in the order both emails list them.
 */
const allLines = [
  'Restaurant: Bella Casa',
  'Contact: Mary Example',
  'Email: mary@example.com',
  'Phone: +14165550182',
  'City: Toronto',
  'News and offers: yes',
  'Language: en',
  'Sent: 2026-12-12T16:20:01.000Z',
  'Page: /opening-soon',
  'Campaign tags: utm_source=instagram, utm_campaign=spring launch',
  'Came from: l.instagram.com',
  'Device: phone',
  'Browser language: fr-ca',
  `Invitation consent: invite-v2, SHA-256 ${'a'.repeat(64)}`,
  `News consent: news-v4, SHA-256 ${'b'.repeat(64)}`,
  'Terms accepted: terms-2026-12',
  'Privacy notice accepted: privacy-2026-12',
];

describe('leadNotificationEmail', () => {
  it('carries every detail the person gave and the consent proof: it is the backup copy', () => {
    const email = leadNotificationEmail(lead);
    expect(email.subject).toBe('New restaurant lead: Bella Casa');
    expect(email.text.split('\n')).toEqual([
      'Bella Casa asked for an invitation to Abar.',
      '',
      ...allLines,
      `Lead: ${lead.leadId}`,
      '',
      expect.stringMatching(/restaurant_leads.*backup copy/),
    ]);
  });

  it('says what was not given, and leaves out the news consent when the box was not ticked', () => {
    const text = leadNotificationEmail({ ...minimal, leadId: lead.leadId }).text;
    expect(text).toContain('Phone: not given');
    expect(text).toContain('City: not given');
    expect(text).toContain('News and offers: no');
    expect(text).not.toContain('News consent');
    expect(text).toContain(`Invitation consent: invite-v2, SHA-256 ${'a'.repeat(64)}`);
    expect(text).toContain('Terms accepted: terms-2026-12');
    expect(text).toContain('Privacy notice accepted: privacy-2026-12');
    expect(text).not.toMatch(/Campaign tags|Came from|Device|Browser language/);
  });
});

describe('leadBackupEmail', () => {
  it('says the lead may not be saved, with every detail needed to add it by hand', () => {
    const email = leadBackupEmail(details);
    expect(email.subject).toBe('New restaurant lead (not saved, database unavailable): Bella Casa');
    expect(email.text.split('\n')).toEqual([
      expect.stringMatching(/^Bella Casa asked .* database could not be reached/),
      '',
      ...allLines,
      '',
      expect.stringMatching(/check restaurant_leads for this email address.*RUNBOOK/),
    ]);
    expect(email.text).not.toContain('Lead:');
  });
});

describe('createResendNotifier', () => {
  const options = {
    apiKey: 're_example',
    from: 'Abar <hello@example.com>',
    to: 'founder@example.com',
  };

  function ok() {
    return vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(new Response(JSON.stringify({ id: 'email-id' }), { status: 200 })),
    );
  }

  function sent(fetch: ReturnType<typeof ok>) {
    const [url, init] = fetch.mock.calls[0] ?? [];
    return {
      url,
      init,
      headers: new Headers(init?.headers),
      body: JSON.parse(typeof init?.body === 'string' ? init.body : 'null') as unknown,
    };
  }

  it('sends one email per lead, using the lead id as the idempotency key', async () => {
    const fetch = ok();
    await createResendNotifier({ ...options, fetch }).notify(lead);
    const { url, init, headers, body } = sent(fetch);
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect(headers.get('Authorization')).toBe('Bearer re_example');
    expect(headers.get('Idempotency-Key')).toBe(`lead-${lead.leadId}`);
    expect(body).toEqual({
      from: 'Abar <hello@example.com>',
      to: ['founder@example.com'],
      ...leadNotificationEmail(lead),
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends the "not saved" email to the same address, without an idempotency key', async () => {
    const fetch = ok();
    await createResendNotifier({ ...options, fetch }).sendBackup(details);
    const { url, headers, body } = sent(fetch);
    expect(url).toBe('https://api.resend.com/emails');
    expect(headers.get('Authorization')).toBe('Bearer re_example');
    expect(headers.has('Idempotency-Key')).toBe(false);
    expect(body).toEqual({
      from: 'Abar <hello@example.com>',
      to: ['founder@example.com'],
      ...leadBackupEmail(details),
    });
  });

  it('reports only the status of a refused email', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(new Response('{"message":"Bella Casa rejected"}', { status: 422 })),
    );
    const notifier = createResendNotifier({ ...options, fetch });
    for (const attempt of [notifier.notify(lead), notifier.sendBackup(details)]) {
      const error = await attempt.catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(LeadNotifyError);
      expect((error as Error).message).toBe('Resend answered 422');
    }
  });

  it('uses the global fetch by default', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    await createResendNotifier(options).notify(lead);
    expect(spy).toHaveBeenCalledOnce();
  });
});

describe('sendLeadNotification', () => {
  function deps(overrides: { notify?: () => Promise<void>; mark?: () => Promise<void> } = {}) {
    return {
      notifier: { notify: vi.fn(overrides.notify ?? (() => Promise.resolve())) },
      store: { markNotified: vi.fn(overrides.mark ?? (() => Promise.resolve())) },
      reportError: vi.fn(() => Promise.resolve()),
    };
  }

  it('sends the email, then records that it was sent', async () => {
    const d = deps();
    await sendLeadNotification(lead, d);
    expect(d.notifier.notify).toHaveBeenCalledWith(lead);
    expect(d.store.markNotified).toHaveBeenCalledWith(lead.leadId);
    expect(d.reportError).not.toHaveBeenCalled();
  });

  it('reports a failed email and leaves the lead unmarked, so it can be found later', async () => {
    const failure = new LeadNotifyError('Resend answered 500');
    const d = deps({ notify: () => Promise.reject(failure) });
    await expect(sendLeadNotification(lead, d)).resolves.toBeUndefined();
    expect(d.reportError).toHaveBeenCalledWith(failure);
    expect(d.store.markNotified).not.toHaveBeenCalled();
  });

  it('reports a failed mark without throwing', async () => {
    const failure = new Error('mark failed');
    const d = deps({ mark: () => Promise.reject(failure) });
    await expect(sendLeadNotification(lead, d)).resolves.toBeUndefined();
    expect(d.reportError).toHaveBeenCalledWith(failure);
  });
});

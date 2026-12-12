/** @vitest-environment node */
import { describe, expect, it, vi } from 'vitest';

import {
  createResendNotifier,
  type LeadNotice,
  leadNotificationEmail,
  LeadNotifyError,
  sendLeadNotification,
} from './notify';

const lead: LeadNotice = {
  leadId: '6f1c2a54-3b1e-4c1f-9d2a-1b2c3d4e5f60',
  restaurantName: 'Bella Casa',
  contactName: 'Mary Example',
  city: 'Toronto',
};

describe('leadNotificationEmail', () => {
  it('names the restaurant, the contact and the city, and nothing more personal', () => {
    const email = leadNotificationEmail(lead);
    expect(email.subject).toBe('New restaurant lead: Bella Casa');
    expect(email.text).toContain('Contact: Mary Example');
    expect(email.text).toContain('City: Toronto');
    expect(email.text).toContain(`Lead: ${lead.leadId}`);
    expect(email.text).not.toMatch(/@|\+1/);
  });

  it('says when no city was given', () => {
    expect(leadNotificationEmail({ ...lead, city: undefined }).text).toContain('City: not given');
  });
});

describe('createResendNotifier', () => {
  const options = {
    apiKey: 're_example',
    from: 'Abar <hello@example.com>',
    to: 'founder@example.com',
  };

  it('sends one email per lead, using the lead id as the idempotency key', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(new Response(JSON.stringify({ id: 'email-id' }), { status: 200 })),
    );
    await createResendNotifier({ ...options, fetch }).notify(lead);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer re_example');
    expect(headers.get('Idempotency-Key')).toBe(`lead-${lead.leadId}`);
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : 'null')).toEqual({
      from: 'Abar <hello@example.com>',
      to: ['founder@example.com'],
      ...leadNotificationEmail(lead),
    });
  });

  it('reports only the status of a refused email', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(new Response('{"message":"Bella Casa rejected"}', { status: 422 })),
    );
    const error = await createResendNotifier({ ...options, fetch })
      .notify(lead)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(LeadNotifyError);
    expect((error as Error).message).toBe('Resend answered 422');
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

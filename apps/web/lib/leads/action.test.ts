/** @vitest-environment node */
import { createHmac } from 'node:crypto';

import { leadConsentWording } from '@tekmadev/abar-shared/consent';
import { t } from '@tekmadev/abar-shared/copy';
import { LEGAL_VERSIONS } from '@tekmadev/abar-shared/legal';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

import type { LeadServerConfig } from './config';
import { initialLeadFormState } from './state';

const scheduled: (() => unknown)[] = [];
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    scheduled.push(task);
  },
}));

const requestHeaders = new Headers();
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(requestHeaders) }));

const leadFormSetup = vi.fn();
const leadServerConfig = vi.fn<() => LeadServerConfig | undefined>();
vi.mock('./config', () => ({ leadFormSetup, leadServerConfig }));

const reportServerError = vi.fn<(error: unknown, area: string) => Promise<void>>(() =>
  Promise.resolve(),
);
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));

const { submitLeadAction } = await import('./action');

const LEAD_ID = '6f1c2a54-3b1e-4c1f-9d2a-1b2c3d4e5f60';
const business = {
  legalName: 'Example Company Inc.',
  mailingAddress: '100 Example Street, Toronto, ON',
  contactEmail: 'hello@example.com',
  privacyContact: 'Privacy Officer',
};
const config: LeadServerConfig = {
  supabaseUrl: 'https://exampleprodref.supabase.co',
  secretKey: 'sb_secret_example',
  ipSecret: 'x'.repeat(32),
  trustRealIp: true,
  email: { apiKey: 're_example', from: 'Abar <hello@example.com>', teamTo: 'team@example.com' },
};

function filledForm() {
  const data = new FormData();
  data.set('restaurantName', 'Bella Casa');
  data.set('contactName', 'Mary Example');
  data.set('email', 'mary@example.com');
  data.set('acceptTerms', 'on');
  return data;
}

function urlOf(input: string | URL | Request): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

async function runScheduled() {
  while (scheduled.length > 0) await scheduled.shift()?.();
}

let fetchSpy: MockInstance<typeof fetch>;
let submitResponse: () => Response;
let emailResponse: () => Response;

function bodyOf(index: number): Record<string, unknown> {
  const body = fetchSpy.mock.calls[index]?.[1]?.body;
  return JSON.parse(typeof body === 'string' ? body : 'null') as Record<string, unknown>;
}

beforeEach(() => {
  leadFormSetup.mockReturnValue({
    consent: {
      invite: leadConsentWording('invite', business),
      news: leadConsentWording('news', business),
    },
    contactEmail: business.contactEmail,
    business,
  });
  leadServerConfig.mockReturnValue(config);
  requestHeaders.set('x-real-ip', '203.0.113.7');
  submitResponse = () =>
    new Response(JSON.stringify({ outcome: 'created', lead_id: LEAD_ID }), { status: 200 });
  emailResponse = () => new Response('{"id":"email"}', { status: 200 });
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = urlOf(input);
    if (url.endsWith('/rpc/submit_restaurant_lead')) return Promise.resolve(submitResponse());
    if (url.endsWith('/rpc/mark_restaurant_lead_notified')) {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return Promise.resolve(emailResponse());
  });
});

afterEach(() => {
  scheduled.length = 0;
  for (const name of ['x-real-ip', 'referer', 'user-agent', 'accept-language']) {
    requestHeaders.delete(name);
  }
});

describe('submitLeadAction', () => {
  it('stores and sends nothing while the form is switched off', async () => {
    leadFormSetup.mockReturnValue(undefined);
    const state = await submitLeadAction(initialLeadFormState, filledForm());
    expect(state).toEqual({
      status: 'error',
      values: {
        restaurantName: 'Bella Casa',
        contactName: 'Mary Example',
        email: 'mary@example.com',
        phone: '',
        city: '',
        acceptTerms: true,
        newsOptIn: false,
      },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    await runScheduled();
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('still points at the fields to fix while switched off, so every preview behaves the same', async () => {
    leadFormSetup.mockReturnValue(undefined);
    const data = filledForm();
    data.delete('acceptTerms');
    data.set('email', 'mary@example');
    const state = await submitLeadAction(initialLeadFormState, data);
    expect(state).toEqual({
      status: 'invalid',
      values: {
        restaurantName: 'Bella Casa',
        contactName: 'Mary Example',
        email: 'mary@example',
        phone: '',
        city: '',
        acceptTerms: false,
        newsOptIn: false,
      },
      fieldErrors: { email: 'leads.errors.email', acceptTerms: 'leads.errors.acceptTerms' },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('refuses a form without the box that accepts the terms, and stores nothing', async () => {
    const data = filledForm();
    data.delete('acceptTerms');
    const state = await submitLeadAction(initialLeadFormState, data);
    expect(state).toMatchObject({
      status: 'invalid',
      fieldErrors: { acceptTerms: 'leads.errors.acceptTerms' },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reports missing server settings instead of failing silently', async () => {
    leadServerConfig.mockReturnValue(undefined);
    const state = await submitLeadAction(initialLeadFormState, filledForm());
    expect(state.status).toBe('error');
    expect(fetchSpy).not.toHaveBeenCalled();
    await runScheduled();
    expect(reportServerError).toHaveBeenCalledWith(expect.any(Error), 'lead-form');
  });

  it('stores where the lead came from, read from the request and the referring site the form saw', async () => {
    requestHeaders.set('referer', 'https://abar.food/?utm_source=newsletter&utm_medium=email');
    requestHeaders.set('user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0');
    requestHeaders.set('accept-language', 'en-CA,en;q=0.9');
    const data = filledForm();
    data.set('referrer', 'www.google.com');
    await expect(submitLeadAction(initialLeadFormState, data)).resolves.toEqual({
      status: 'success',
    });
    expect(bodyOf(0)).toMatchObject({
      p_utm_source: 'newsletter',
      p_utm_medium: 'email',
      p_referrer_host: 'www.google.com',
      p_device_class: 'desktop',
      p_browser_language: 'en-ca',
    });
  });

  it('stores the lead with the hashed IP, then emails the restaurant and the team after the response', async () => {
    const state = await submitLeadAction(initialLeadFormState, filledForm());
    expect(state).toEqual({ status: 'success' });
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(bodyOf(0)).toMatchObject({
      p_restaurant_name: 'Bella Casa',
      p_source_path: '/opening-soon',
      p_locale: 'en',
      p_invite_wording_version: 'invite-v3',
      p_invite_wording_hash: leadConsentWording('invite', business).sha256,
      p_terms_version: LEGAL_VERSIONS.terms,
      p_privacy_version: LEGAL_VERSIONS.privacy,
      p_news_opt_in: false,
      p_ip_hmac: createHmac('sha256', config.ipSecret).update('203.0.113.7').digest('hex'),
    });

    await runScheduled();
    expect(fetchSpy.mock.calls.map(([input]) => urlOf(input))).toEqual([
      'https://exampleprodref.supabase.co/rest/v1/rpc/submit_restaurant_lead',
      'https://api.resend.com/emails',
      'https://api.resend.com/emails',
      'https://exampleprodref.supabase.co/rest/v1/rpc/mark_restaurant_lead_notified',
    ]);
    expect(bodyOf(3)).toEqual({ p_lead_id: LEAD_ID });
    expect(reportServerError).not.toHaveBeenCalled();

    // The restaurant's confirmation: to the address they gave, replies to the business, with
    // the business details from the form's setup and links to the live site.
    const confirmation = bodyOf(1);
    expect(confirmation).toMatchObject({
      from: 'Abar <hello@example.com>',
      to: ['mary@example.com'],
      reply_to: business.contactEmail,
      subject: t('leads.confirmation.subject'),
      headers: { 'List-Unsubscribe': `<mailto:${business.contactEmail}?subject=unsubscribe>` },
    });
    expect(confirmation.text).toEqual(expect.stringContaining(business.mailingAddress));
    expect(confirmation.html).toEqual(expect.stringContaining('https://abar.food/privacy'));
    expect(fetchSpy.mock.calls[1]?.[1]?.headers).toMatchObject({
      'Idempotency-Key': `confirm-${LEAD_ID}`,
    });

    // The team's email is the backup copy: every detail the person gave.
    const email = bodyOf(2);
    expect(email).toMatchObject({
      to: ['team@example.com'],
      subject: 'New restaurant lead: Bella Casa',
    });
    expect(email.text).toEqual(expect.stringContaining('Email: mary@example.com'));
    expect(email.text).toEqual(expect.stringContaining('Contact: Mary Example'));
    expect(email.text).toEqual(expect.stringContaining('Page: /opening-soon'));
    expect(email.text).toEqual(expect.stringMatching(/^Sent: \d{4}-\d{2}-\d{2}T/m));
    expect(email.text).toEqual(expect.stringContaining(`Terms accepted: ${LEGAL_VERSIONS.terms}`));
    expect(email.text).toEqual(
      expect.stringContaining(`Privacy notice accepted: ${LEGAL_VERSIONS.privacy}`),
    );
  });

  it('records the versions in force, whatever the form claims', async () => {
    const data = filledForm();
    data.set('termsVersion', 'terms-1999-01');
    data.set('p_terms_version', 'terms-1999-01');
    data.set('p_privacy_version', 'privacy-1999-01');
    await submitLeadAction(initialLeadFormState, data);
    expect(bodyOf(0)).toMatchObject({
      p_terms_version: 'terms-2026-12',
      p_privacy_version: 'privacy-2026-12',
    });
  });

  it('reports a failed email without bothering the person', async () => {
    fetchSpy.mockImplementation((input) =>
      Promise.resolve(
        urlOf(input).includes('resend')
          ? new Response('{}', { status: 500 })
          : new Response(JSON.stringify({ outcome: 'created', lead_id: LEAD_ID })),
      ),
    );
    await expect(submitLeadAction(initialLeadFormState, filledForm())).resolves.toEqual({
      status: 'success',
    });
    await runScheduled();
    expect(reportServerError).toHaveBeenCalledWith(expect.any(Error), 'lead-form');
  });

  it('trusts x-real-ip only on Vercel', async () => {
    leadServerConfig.mockReturnValue({ ...config, trustRealIp: false });
    await submitLeadAction(initialLeadFormState, filledForm());
    expect(bodyOf(0)).not.toHaveProperty('p_ip_hmac');
  });

  it('sends no email when Resend is not set up', async () => {
    leadServerConfig.mockReturnValue({ ...config, email: undefined });
    await submitLeadAction(initialLeadFormState, filledForm());
    expect(scheduled).toHaveLength(0);
  });

  it('sends only the confirmation when no team address is set', async () => {
    leadServerConfig.mockReturnValue({
      ...config,
      email: { apiKey: 're_example', from: 'Abar <hello@example.com>' },
    });
    await submitLeadAction(initialLeadFormState, filledForm());
    await runScheduled();
    expect(fetchSpy.mock.calls.map(([input]) => urlOf(input))).toEqual([
      'https://exampleprodref.supabase.co/rest/v1/rpc/submit_restaurant_lead',
      'https://api.resend.com/emails',
    ]);
    expect(bodyOf(1)).toMatchObject({ to: ['mary@example.com'] });
  });

  it('sends no confirmation for an address that is already on the list', async () => {
    submitResponse = () => new Response(JSON.stringify({ outcome: 'duplicate', lead_id: null }));
    await expect(submitLeadAction(initialLeadFormState, filledForm())).resolves.toEqual({
      status: 'success',
    });
    await runScheduled();
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it('sends no confirmation to a bot that filled the hidden field', async () => {
    const data = filledForm();
    data.set('website', 'https://example.com');
    await submitLeadAction(initialLeadFormState, data);
    await runScheduled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reports a storage failure and keeps what was typed', async () => {
    leadServerConfig.mockReturnValue({ ...config, email: undefined });
    submitResponse = () => new Response('{"code":"57014"}', { status: 500 });
    const state = await submitLeadAction(initialLeadFormState, filledForm());
    expect(state).toMatchObject({ status: 'error', values: { email: 'mary@example.com' } });
    await runScheduled();
    expect(reportServerError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'submit_restaurant_lead answered 500 (57014)' }),
      'lead-form',
    );
  });

  describe('when the database cannot be reached', () => {
    it('emails the lead before answering, and thanks the person once it is sent', async () => {
      submitResponse = () => new Response('', { status: 540 });
      const state = await submitLeadAction(initialLeadFormState, filledForm());
      expect(state).toEqual({ status: 'success' });
      // Sent before the action answered, not scheduled with after().
      expect(fetchSpy.mock.calls.map(([input]) => urlOf(input))).toEqual([
        'https://exampleprodref.supabase.co/rest/v1/rpc/submit_restaurant_lead',
        'https://api.resend.com/emails',
      ]);
      const email = bodyOf(1);
      expect(email.subject).toBe(
        'New restaurant lead (not saved, database unavailable): Bella Casa',
      );
      expect(email.to).toEqual(['team@example.com']);
      expect(email.text).toEqual(expect.stringContaining('Email: mary@example.com'));
      expect(email.text).toEqual(
        expect.stringContaining(
          `Invitation consent: invite-v3, SHA-256 ${leadConsentWording('invite', business).sha256}`,
        ),
      );
      expect(email.text).toEqual(
        expect.stringContaining(`Terms accepted: ${LEGAL_VERSIONS.terms}`),
      );

      // The outage is reported after the response, with no personal data.
      expect(reportServerError).not.toHaveBeenCalled();
      await runScheduled();
      expect(reportServerError).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ message: 'submit_restaurant_lead answered 540' }),
        'lead-form',
      );
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('also covers no answer at all', async () => {
      fetchSpy.mockImplementation((input) =>
        urlOf(input).includes('supabase')
          ? Promise.reject(new TypeError('fetch failed'))
          : Promise.resolve(emailResponse()),
      );
      await expect(submitLeadAction(initialLeadFormState, filledForm())).resolves.toEqual({
        status: 'success',
      });
      expect(bodyOf(1).subject).toMatch(/not saved, database unavailable/);
    });

    it('shows the error when the email fails too, and reports both', async () => {
      submitResponse = () => new Response('', { status: 503 });
      emailResponse = () => new Response('{}', { status: 500 });
      const state = await submitLeadAction(initialLeadFormState, filledForm());
      expect(state).toMatchObject({ status: 'error', values: { email: 'mary@example.com' } });
      await runScheduled();
      expect(reportServerError.mock.calls.map(([error]) => (error as Error).message)).toEqual([
        'submit_restaurant_lead answered 503',
        'Resend answered 500',
      ]);
    });

    it('shows the error when no team address is set, and sends nothing', async () => {
      leadServerConfig.mockReturnValue({
        ...config,
        email: { apiKey: 're_example', from: 'Abar <hello@example.com>' },
      });
      submitResponse = () => new Response('', { status: 540 });
      const state = await submitLeadAction(initialLeadFormState, filledForm());
      expect(state.status).toBe('error');
      expect(fetchSpy).toHaveBeenCalledOnce();
    });

    it('keeps its limits from one request to the next: one IP gets five emails, then none', async () => {
      // An address no other test uses: the limits last as long as the module.
      requestHeaders.set('x-real-ip', '198.51.100.9');
      submitResponse = () => new Response('', { status: 540 });
      for (let i = 0; i < 5; i += 1) {
        await expect(submitLeadAction(initialLeadFormState, filledForm())).resolves.toEqual({
          status: 'success',
        });
      }
      fetchSpy.mockClear();
      const state = await submitLeadAction(initialLeadFormState, filledForm());
      expect(state).toMatchObject({
        status: 'rate_limited',
        values: { email: 'mary@example.com' },
      });
      // The database was tried; no email was sent.
      expect(fetchSpy.mock.calls.map(([input]) => urlOf(input))).toEqual([
        'https://exampleprodref.supabase.co/rest/v1/rpc/submit_restaurant_lead',
      ]);
    });
  });

  it('never emails a lead the database refused', async () => {
    submitResponse = () => new Response('{"code":"23514"}', { status: 400 });
    const state = await submitLeadAction(initialLeadFormState, filledForm());
    expect(state.status).toBe('error');
    expect(fetchSpy).toHaveBeenCalledOnce();
    await runScheduled();
    expect(fetchSpy).toHaveBeenCalledOnce();
  });
});

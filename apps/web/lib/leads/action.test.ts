/** @vitest-environment node */
import { createHmac } from 'node:crypto';

import { leadConsentWording } from '@tekmadev/abar-shared/consent';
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

const reportServerError = vi.fn(() => Promise.resolve());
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
  notify: { apiKey: 're_example', from: 'Abar <hello@example.com>', to: 'founder@example.com' },
};

function filledForm() {
  const data = new FormData();
  data.set('restaurantName', 'Bella Casa');
  data.set('contactName', 'Mary Example');
  data.set('email', 'mary@example.com');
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
  });
  leadServerConfig.mockReturnValue(config);
  requestHeaders.set('x-real-ip', '203.0.113.7');
  submitResponse = () =>
    new Response(JSON.stringify({ outcome: 'created', lead_id: LEAD_ID }), { status: 200 });
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = urlOf(input);
    if (url.endsWith('/rpc/submit_restaurant_lead')) return Promise.resolve(submitResponse());
    if (url.endsWith('/rpc/mark_restaurant_lead_notified')) {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return Promise.resolve(new Response('{"id":"email"}', { status: 200 }));
  });
});

afterEach(() => {
  scheduled.length = 0;
  requestHeaders.delete('x-real-ip');
});

describe('submitLeadAction', () => {
  it('does nothing while the form is switched off', async () => {
    leadFormSetup.mockReturnValue(undefined);
    const state = await submitLeadAction(initialLeadFormState, filledForm());
    expect(state).toMatchObject({ status: 'error', values: { restaurantName: 'Bella Casa' } });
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

  it('stores the lead with the hashed IP, then emails the founder after the response', async () => {
    const state = await submitLeadAction(initialLeadFormState, filledForm());
    expect(state).toEqual({ status: 'success' });
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(bodyOf(0)).toMatchObject({
      p_restaurant_name: 'Bella Casa',
      p_source_path: '/opening-soon',
      p_locale: 'en',
      p_invite_wording_version: 'invite-v1',
      p_invite_wording_hash: leadConsentWording('invite', business).sha256,
      p_ip_hmac: createHmac('sha256', config.ipSecret).update('203.0.113.7').digest('hex'),
    });

    await runScheduled();
    expect(fetchSpy.mock.calls.map(([input]) => urlOf(input))).toEqual([
      'https://exampleprodref.supabase.co/rest/v1/rpc/submit_restaurant_lead',
      'https://api.resend.com/emails',
      'https://exampleprodref.supabase.co/rest/v1/rpc/mark_restaurant_lead_notified',
    ]);
    expect(bodyOf(2)).toEqual({ p_lead_id: LEAD_ID });
    expect(reportServerError).not.toHaveBeenCalled();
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

  it('sends no email when the notification is not set up', async () => {
    leadServerConfig.mockReturnValue({ ...config, notify: undefined });
    await submitLeadAction(initialLeadFormState, filledForm());
    expect(scheduled).toHaveLength(0);
  });

  it('reports a storage failure and keeps what was typed', async () => {
    submitResponse = () => new Response('{"code":"57014"}', { status: 500 });
    const state = await submitLeadAction(initialLeadFormState, filledForm());
    expect(state).toMatchObject({ status: 'error', values: { email: 'mary@example.com' } });
    await runScheduled();
    expect(reportServerError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'submit_restaurant_lead answered 500 (57014)' }),
      'lead-form',
    );
  });
});

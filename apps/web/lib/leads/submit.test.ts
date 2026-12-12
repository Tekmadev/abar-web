/** @vitest-environment node */
import { createHmac } from 'node:crypto';

import type { ConsentWording } from '@tekmadev/abar-shared/consent';
import { describe, expect, it, vi } from 'vitest';

import type { LeadOutcome, LeadRecord } from './store';
import {
  MIN_FILL_MS,
  readLeadValues,
  sentTooFast,
  submitLead,
  type SubmitLeadDeps,
} from './submit';

const LEAD_ID = '6f1c2a54-3b1e-4c1f-9d2a-1b2c3d4e5f60';
const IP_SECRET = 'x'.repeat(32);

const consent: { invite: ConsentWording; news: ConsentWording } = {
  invite: { kind: 'invite', version: 'invite-v1', text: 'Invite wording.', sha256: 'a'.repeat(64) },
  news: { kind: 'news', version: 'news-v1', text: 'News wording.', sha256: 'b'.repeat(64) },
};

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const filled = {
  restaurantName: ' Bella Casa ',
  contactName: 'Mary Example',
  email: 'mary@example.com',
  phone: '(416) 555-0182',
  city: 'Toronto',
};

function setup(outcome: LeadOutcome | Error = { outcome: 'created', leadId: LEAD_ID }) {
  const submit = vi.fn<(lead: LeadRecord) => Promise<LeadOutcome>>(() =>
    outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome),
  );
  const deps: SubmitLeadDeps = {
    store: { submit },
    consent,
    locale: 'en',
    sourcePath: '/opening-soon',
    ip: '203.0.113.7',
    ipSecret: IP_SECRET,
    onCreated: vi.fn(),
    reportError: vi.fn(),
  };
  return { deps, submit };
}

describe('submitLead', () => {
  it('stores a valid lead with the consent it was shown and a hashed IP', async () => {
    const { deps, submit } = setup();
    await expect(submitLead(form(filled), deps)).resolves.toEqual({ status: 'success' });
    expect(submit).toHaveBeenCalledWith({
      restaurantName: 'Bella Casa',
      contactName: 'Mary Example',
      email: 'mary@example.com',
      phone: '+14165550182',
      city: 'Toronto',
      locale: 'en',
      sourcePath: '/opening-soon',
      invite: { version: 'invite-v1', sha256: 'a'.repeat(64) },
      news: undefined,
      ipHmac: createHmac('sha256', IP_SECRET).update('203.0.113.7').digest('hex'),
    });
    expect(deps.onCreated).toHaveBeenCalledWith({
      leadId: LEAD_ID,
      restaurantName: 'Bella Casa',
      contactName: 'Mary Example',
      city: 'Toronto',
    });
  });

  it('records the news consent only when the box was ticked', async () => {
    for (const value of ['on', 'true']) {
      const { deps, submit } = setup();
      await submitLead(form({ ...filled, newsOptIn: value }), deps);
      expect(submit.mock.calls[0]?.[0].news).toEqual({
        version: 'news-v1',
        sha256: 'b'.repeat(64),
      });
    }
    const { deps, submit } = setup();
    await submitLead(form({ ...filled, newsOptIn: 'yes please' }), deps);
    expect(submit.mock.calls[0]?.[0].news).toBeUndefined();
  });

  it('stores no IP hash when the IP is unknown', async () => {
    const { deps, submit } = setup();
    await submitLead(form(filled), { ...deps, ip: undefined });
    expect(submit.mock.calls[0]?.[0].ipHmac).toBeUndefined();
  });

  it('answers a known email exactly like a new one, without a second notification', async () => {
    const { deps } = setup({ outcome: 'duplicate' });
    await expect(submitLead(form(filled), deps)).resolves.toEqual({ status: 'success' });
    expect(deps.onCreated).not.toHaveBeenCalled();
  });

  it('says so when this IP sent too many forms, and keeps what was typed', async () => {
    const { deps } = setup({ outcome: 'rate_limited' });
    await expect(submitLead(form({ ...filled, newsOptIn: 'on' }), deps)).resolves.toEqual({
      status: 'rate_limited',
      values: { ...filled, newsOptIn: true },
    });
  });

  it('reports a storage failure and keeps what was typed', async () => {
    const failure = new Error('submit_restaurant_lead answered 500');
    const { deps } = setup(failure);
    await expect(submitLead(form(filled), deps)).resolves.toEqual({
      status: 'error',
      values: { ...filled, newsOptIn: false },
    });
    expect(deps.reportError).toHaveBeenCalledWith(failure);
  });

  it('points at each field that needs another look, with copy keys', async () => {
    const { deps, submit } = setup();
    const state = await submitLead(
      form({
        restaurantName: '',
        contactName: 'x'.repeat(121),
        email: 'mary@example',
        phone: '555',
        city: 'Tor\nonto',
      }),
      deps,
    );
    expect(state).toEqual({
      status: 'invalid',
      values: {
        restaurantName: '',
        contactName: 'x'.repeat(120),
        email: 'mary@example',
        phone: '555',
        city: 'Tor\nonto',
        newsOptIn: false,
      },
      fieldErrors: {
        restaurantName: 'leads.errors.required',
        contactName: 'leads.errors.tooLong',
        email: 'leads.errors.email',
        phone: 'leads.errors.phone',
        city: 'leads.errors.invalid',
      },
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it('treats missing fields as empty', async () => {
    const { deps } = setup();
    const state = await submitLead(new FormData(), deps);
    expect(state).toMatchObject({
      status: 'invalid',
      fieldErrors: {
        restaurantName: 'leads.errors.required',
        contactName: 'leads.errors.required',
        email: 'leads.errors.required',
      },
    });
  });

  it('never stores a form whose honeypot is filled in, and still says thank you', async () => {
    const { deps, submit } = setup();
    await expect(
      submitLead(form({ ...filled, website: 'https://spam.example' }), deps),
    ).resolves.toEqual({ status: 'success' });
    expect(submit).not.toHaveBeenCalled();
    // Even an invalid form: a bot learns nothing from the answer.
    await expect(submitLead(form({ website: 'x' }), deps)).resolves.toEqual({ status: 'success' });
  });

  it('never stores a form sent faster than a person can fill it in', async () => {
    const { deps, submit } = setup();
    const fast = form({
      ...filled,
      startedAt: '1000000',
      submittedAt: String(1000000 + MIN_FILL_MS - 1),
    });
    await expect(submitLead(fast, deps)).resolves.toEqual({ status: 'success' });
    expect(submit).not.toHaveBeenCalled();

    const human = form({
      ...filled,
      startedAt: '1000000',
      submittedAt: String(1000000 + MIN_FILL_MS),
    });
    await submitLead(human, deps);
    expect(submit).toHaveBeenCalledOnce();
  });

  it('treats a file where text belongs as an empty value', async () => {
    const { deps, submit } = setup();
    const data = form(filled);
    data.set('city', new File(['x'], 'city.txt'));
    await expect(submitLead(data, deps)).resolves.toEqual({ status: 'success' });
    expect(submit.mock.calls[0]?.[0].city).toBeUndefined();
  });
});

describe('sentTooFast', () => {
  it('skips the check without JavaScript, when there are no timestamps', () => {
    expect(sentTooFast(form({}))).toBe(false);
    expect(sentTooFast(form({ startedAt: '1000' }))).toBe(false);
    expect(sentTooFast(form({ submittedAt: '1000' }))).toBe(false);
  });

  it('counts tampered timestamps as a bot', () => {
    expect(sentTooFast(form({ startedAt: 'soon', submittedAt: '9000' }))).toBe(true);
    expect(sentTooFast(form({ startedAt: '1000', submittedAt: '-9000' }))).toBe(true);
    expect(sentTooFast(form({ startedAt: '1e9', submittedAt: '9000' }))).toBe(true);
  });

  it('compares the two times from the same browser clock', () => {
    expect(sentTooFast(form({ startedAt: '5000', submittedAt: '7499' }))).toBe(true);
    expect(sentTooFast(form({ startedAt: '5000', submittedAt: '7500' }))).toBe(false);
    // A clock that went backwards is not a person filling in a form.
    expect(sentTooFast(form({ startedAt: '9000', submittedAt: '5000' }))).toBe(true);
  });
});

describe('readLeadValues', () => {
  it('cuts each value to its field size, so an echo is never bigger than the form', () => {
    const values = readLeadValues(
      form({
        restaurantName: 'r'.repeat(500),
        contactName: 'c'.repeat(500),
        email: 'e'.repeat(500),
        phone: '4'.repeat(500),
        city: 'y'.repeat(500),
        website: 'never echoed',
      }),
    );
    expect(values.restaurantName).toHaveLength(120);
    expect(values.contactName).toHaveLength(120);
    expect(values.email).toHaveLength(254);
    expect(values.phone).toHaveLength(32);
    expect(values.city).toHaveLength(80);
    expect(Object.keys(values)).not.toContain('website');
  });
});

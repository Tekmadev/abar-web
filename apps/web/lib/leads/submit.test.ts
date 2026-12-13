/** @vitest-environment node */
import { createHmac } from 'node:crypto';

import type { LeadConsentWording } from '@tekmadev/abar-shared/consent';
import { describe, expect, it, vi } from 'vitest';

import { type BackupEmailLimiter, createBackupEmailLimiter } from './backup-limit';
import type { LeadDetails } from './notify';
import { type LeadOutcome, type LeadRecord, LeadStoreError } from './store';
import {
  checkLeadForm,
  MIN_FILL_MS,
  readLeadValues,
  sentTooFast,
  submitLead,
  type SubmitLeadDeps,
} from './submit';

const LEAD_ID = '6f1c2a54-3b1e-4c1f-9d2a-1b2c3d4e5f60';
const IP_SECRET = 'x'.repeat(32);
const NOW = new Date('2026-12-12T16:20:01.000Z');

const consent: { invite: LeadConsentWording; news: LeadConsentWording } = {
  invite: { kind: 'invite', version: 'invite-v2', text: 'Invite wording.', sha256: 'a'.repeat(64) },
  news: { kind: 'news', version: 'news-v4', text: 'News wording.', sha256: 'b'.repeat(64) },
};

/** The versions of the terms and the privacy notice the server holds (`LEGAL_VERSIONS`). */
const legal = { terms: 'terms-test', privacy: 'privacy-test' };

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

/** `filled`, with the required box ticked: a form that can be stored. */
const ticked = { ...filled, acceptTerms: 'on' };

/**
 * What the emails carry for `ticked`: every field, the consent proof, the accepted versions, the
 * page and the time.
 */
const filledDetails: LeadDetails = {
  restaurantName: 'Bella Casa',
  contactName: 'Mary Example',
  email: 'mary@example.com',
  phone: '+14165550182',
  city: 'Toronto',
  locale: 'en',
  sourcePath: '/opening-soon',
  invite: { version: 'invite-v2', sha256: 'a'.repeat(64) },
  news: undefined,
  accepted: legal,
  attribution: { deviceClass: 'phone', browserLanguage: 'fr-ca' },
  submittedAt: '2026-12-12T16:20:01.000Z',
};

/** What the request says about where the lead came from. */
const request = {
  pageUrl: 'https://abar.food/',
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  acceptLanguage: 'fr-CA,fr;q=0.9',
  siteHost: 'abar.food',
};

const IP_HMAC = createHmac('sha256', IP_SECRET).update('203.0.113.7').digest('hex');

function setup(
  outcome: LeadOutcome | Error = { outcome: 'created', leadId: LEAD_ID },
  backup: 'sent' | 'fails' | 'off' = 'sent',
  backupLimiter: BackupEmailLimiter = createBackupEmailLimiter(),
) {
  const submit = vi.fn<(lead: LeadRecord) => Promise<LeadOutcome>>(() =>
    outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome),
  );
  const backupFailure = new Error('Resend answered 500');
  const sendBackup = vi.fn<(lead: LeadDetails) => Promise<void>>(() =>
    backup === 'fails' ? Promise.reject(backupFailure) : Promise.resolve(),
  );
  const deps: SubmitLeadDeps = {
    store: { submit },
    consent,
    legal,
    locale: 'en',
    sourcePath: '/opening-soon',
    ip: '203.0.113.7',
    ipSecret: IP_SECRET,
    request,
    onCreated: vi.fn(),
    sendBackup: backup === 'off' ? undefined : sendBackup,
    backupLimiter,
    now: () => NOW,
    reportError: vi.fn(),
  };
  return { deps, submit, sendBackup, backupFailure };
}

const unavailable = () =>
  new LeadStoreError('submit_restaurant_lead answered 540', { unavailable: true });

describe('submitLead', () => {
  it('stores a valid lead with the consent it was shown and a hashed IP', async () => {
    const { deps, submit } = setup();
    await expect(submitLead(form(ticked), deps)).resolves.toEqual({ status: 'success' });
    expect(submit).toHaveBeenCalledWith({
      restaurantName: 'Bella Casa',
      contactName: 'Mary Example',
      email: 'mary@example.com',
      phone: '+14165550182',
      city: 'Toronto',
      locale: 'en',
      sourcePath: '/opening-soon',
      invite: { version: 'invite-v2', sha256: 'a'.repeat(64) },
      news: undefined,
      accepted: legal,
      attribution: { deviceClass: 'phone', browserLanguage: 'fr-ca' },
      ipHmac: IP_HMAC,
    });
    expect(deps.onCreated).toHaveBeenCalledWith({ ...filledDetails, leadId: LEAD_ID });
  });

  it('stores where the lead came from: the page, the site that sent the person, the device', async () => {
    const { deps, submit } = setup();
    deps.request = {
      ...request,
      pageUrl: 'https://abar.food/?utm_source=Instagram&utm_campaign=spring',
    };
    await submitLead(form({ ...ticked, referrer: 'l.instagram.com' }), deps);
    expect(submit.mock.calls[0]?.[0].attribution).toEqual({
      utmSource: 'instagram',
      utmCampaign: 'spring',
      referrerHost: 'l.instagram.com',
      deviceClass: 'phone',
      browserLanguage: 'fr-ca',
    });
  });

  it('drops a referring site that is not a host name, and still stores the lead', async () => {
    const { deps, submit } = setup();
    await expect(
      submitLead(form({ ...ticked, referrer: 'mary@example.com' }), deps),
    ).resolves.toEqual({ status: 'success' });
    expect(submit.mock.calls[0]?.[0].attribution).toEqual({
      deviceClass: 'phone',
      browserLanguage: 'fr-ca',
    });
  });

  it('gives the new-lead email every detail, with the news consent when it was given', async () => {
    const { deps } = setup();
    await submitLead(form({ ...ticked, newsOptIn: 'on' }), deps);
    expect(deps.onCreated).toHaveBeenCalledWith({
      ...filledDetails,
      news: { version: 'news-v4', sha256: 'b'.repeat(64) },
      leadId: LEAD_ID,
    });
  });

  it('records the news consent only when the box was ticked', async () => {
    for (const value of ['on', 'true']) {
      const { deps, submit } = setup();
      await submitLead(form({ ...ticked, newsOptIn: value }), deps);
      expect(submit.mock.calls[0]?.[0].news).toEqual({
        version: 'news-v4',
        sha256: 'b'.repeat(64),
      });
    }
    const { deps, submit } = setup();
    await submitLead(form({ ...ticked, newsOptIn: 'yes please' }), deps);
    expect(submit.mock.calls[0]?.[0].news).toBeUndefined();
  });

  it('stores no IP hash when the IP is unknown', async () => {
    const { deps, submit } = setup();
    await submitLead(form(ticked), { ...deps, ip: undefined });
    expect(submit.mock.calls[0]?.[0].ipHmac).toBeUndefined();
  });

  it('answers a known email exactly like a new one, without a second notification', async () => {
    const { deps } = setup({ outcome: 'duplicate' });
    await expect(submitLead(form(ticked), deps)).resolves.toEqual({ status: 'success' });
    expect(deps.onCreated).not.toHaveBeenCalled();
  });

  it('says so when this IP sent too many forms, and keeps what was typed', async () => {
    const { deps, sendBackup } = setup({ outcome: 'rate_limited' });
    await expect(submitLead(form({ ...ticked, newsOptIn: 'on' }), deps)).resolves.toEqual({
      status: 'rate_limited',
      values: { ...filled, acceptTerms: true, newsOptIn: true },
    });
    // A limit is an answer from the database, not an outage: nothing is emailed.
    expect(sendBackup).not.toHaveBeenCalled();
    expect(deps.onCreated).not.toHaveBeenCalled();
  });

  it('reports a storage failure and keeps what was typed', async () => {
    const failure = new Error('submit_restaurant_lead answered 500');
    const { deps } = setup(failure);
    await expect(submitLead(form(ticked), deps)).resolves.toEqual({
      status: 'error',
      values: { ...filled, acceptTerms: true, newsOptIn: false },
    });
    expect(deps.reportError).toHaveBeenCalledWith(failure);
  });

  describe('when the database cannot be reached', () => {
    it('emails the whole lead before answering, then thanks the person', async () => {
      const failure = unavailable();
      const { deps, sendBackup } = setup(failure);
      await expect(submitLead(form({ ...ticked, newsOptIn: 'on' }), deps)).resolves.toEqual({
        status: 'success',
      });
      expect(sendBackup).toHaveBeenCalledExactlyOnceWith({
        ...filledDetails,
        news: { version: 'news-v4', sha256: 'b'.repeat(64) },
      });
      // The outage is still reported, without the lead.
      expect(deps.reportError).toHaveBeenCalledExactlyOnceWith(failure);
      expect(deps.onCreated).not.toHaveBeenCalled();
    });

    it('never puts the IP hash in the email', async () => {
      const { deps, sendBackup } = setup(unavailable());
      await submitLead(form(ticked), deps);
      expect(sendBackup.mock.calls[0]?.[0]).not.toHaveProperty('ipHmac');
    });

    it('shows the error, with what was typed, when the email fails too', async () => {
      const failure = unavailable();
      const { deps, sendBackup, backupFailure } = setup(failure, 'fails');
      await expect(submitLead(form(ticked), deps)).resolves.toEqual({
        status: 'error',
        values: { ...filled, acceptTerms: true, newsOptIn: false },
      });
      expect(sendBackup).toHaveBeenCalledOnce();
      expect(deps.reportError).toHaveBeenNthCalledWith(1, failure);
      expect(deps.reportError).toHaveBeenNthCalledWith(2, backupFailure);
    });

    it('shows the error when no notification email is set up', async () => {
      const failure = unavailable();
      const { deps } = setup(failure, 'off');
      await expect(submitLead(form(ticked), deps)).resolves.toEqual({
        status: 'error',
        values: { ...filled, acceptTerms: true, newsOptIn: false },
      });
      expect(deps.reportError).toHaveBeenCalledExactlyOnceWith(failure);
    });

    it('counts each email against this IP and the time, before sending it', async () => {
      const take = vi.fn<BackupEmailLimiter['take']>(() => true);
      const { deps, sendBackup } = setup(unavailable(), 'sent', { take });
      await submitLead(form(ticked), deps);
      expect(take).toHaveBeenCalledExactlyOnceWith(IP_HMAC, NOW.getTime());
      expect(take.mock.invocationCallOrder[0]).toBeLessThan(
        sendBackup.mock.invocationCallOrder[0] ?? 0,
      );

      // An unknown IP counts only towards the limits for everyone.
      take.mockClear();
      await submitLead(form(ticked), { ...deps, ip: undefined });
      expect(take).toHaveBeenCalledExactlyOnceWith(undefined, NOW.getTime());
    });

    it('sends nothing past the limit, and shows the rate-limit message with what was typed', async () => {
      const failure = unavailable();
      const take = vi.fn<BackupEmailLimiter['take']>(() => false);
      const { deps, sendBackup } = setup(failure, 'sent', { take });
      await expect(submitLead(form({ ...ticked, newsOptIn: 'on' }), deps)).resolves.toEqual({
        status: 'rate_limited',
        values: { ...filled, acceptTerms: true, newsOptIn: true },
      });
      expect(sendBackup).not.toHaveBeenCalled();
      // The outage is still reported.
      expect(deps.reportError).toHaveBeenCalledExactlyOnceWith(failure);
    });

    it('emails at most five leads from one IP in ten minutes, as the database allows', async () => {
      const { deps, sendBackup } = setup(unavailable());
      for (let i = 0; i < 5; i += 1) {
        await expect(
          submitLead(form({ ...ticked, email: `mary${String(i)}@example.com` }), deps),
        ).resolves.toEqual({ status: 'success' });
      }
      await expect(submitLead(form(ticked), deps)).resolves.toMatchObject({
        status: 'rate_limited',
      });
      // Another address still gets through.
      await expect(submitLead(form(ticked), { ...deps, ip: '198.51.100.20' })).resolves.toEqual({
        status: 'success',
      });
      expect(sendBackup).toHaveBeenCalledTimes(6);
    });

    it('stops emailing once the instance has sent twenty in an hour, whatever the IP', async () => {
      const { deps, sendBackup } = setup(unavailable());
      for (let i = 0; i < 20; i += 1) {
        await submitLead(form(ticked), { ...deps, ip: `198.51.100.${String(i)}` });
      }
      expect(sendBackup).toHaveBeenCalledTimes(20);
      await expect(
        submitLead(form(ticked), { ...deps, ip: '198.51.100.200' }),
      ).resolves.toMatchObject({ status: 'rate_limited' });
      expect(sendBackup).toHaveBeenCalledTimes(20);
    });

    it('counts a failed email too, so a script cannot retry without end', async () => {
      const { deps, sendBackup } = setup(unavailable(), 'fails');
      for (let i = 0; i < 5; i += 1) {
        await expect(submitLead(form(ticked), deps)).resolves.toMatchObject({ status: 'error' });
      }
      await expect(submitLead(form(ticked), deps)).resolves.toMatchObject({
        status: 'rate_limited',
      });
      expect(sendBackup).toHaveBeenCalledTimes(5);
    });
  });

  it('never touches the email limits while the database answers', async () => {
    for (const outcome of [
      { outcome: 'created', leadId: LEAD_ID },
      { outcome: 'duplicate' },
      { outcome: 'rate_limited' },
    ] as const) {
      const take = vi.fn<BackupEmailLimiter['take']>(() => true);
      const { deps } = setup(outcome, 'sent', { take });
      await submitLead(form(ticked), deps);
      expect(take).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['a refusal', new LeadStoreError('submit_restaurant_lead answered 400 (23514)')],
    ['an answer it does not understand', new LeadStoreError('unexpected result')],
    ['any other error', new Error('boom')],
  ])('never emails a lead after %s from the database', async (_name, failure) => {
    const { deps, sendBackup } = setup(failure);
    await expect(submitLead(form(ticked), deps)).resolves.toMatchObject({ status: 'error' });
    expect(sendBackup).not.toHaveBeenCalled();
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
        acceptTerms: false,
        newsOptIn: false,
      },
      fieldErrors: {
        restaurantName: 'leads.errors.required',
        contactName: 'leads.errors.tooLong',
        email: 'leads.errors.email',
        phone: 'leads.errors.phone',
        city: 'leads.errors.invalid',
        acceptTerms: 'leads.errors.acceptTerms',
      },
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it('stores nothing until the terms and the privacy notice are accepted', async () => {
    const { deps, submit } = setup();
    for (const acceptTerms of [undefined, '', 'yes', 'false']) {
      const sent = acceptTerms === undefined ? form(filled) : form({ ...filled, acceptTerms });
      await expect(submitLead(sent, deps)).resolves.toEqual({
        status: 'invalid',
        values: { ...filled, acceptTerms: false, newsOptIn: false },
        fieldErrors: { acceptTerms: 'leads.errors.acceptTerms' },
      });
    }
    // Ticking news is no stand-in for the required box.
    await expect(submitLead(form({ ...filled, newsOptIn: 'on' }), deps)).resolves.toMatchObject({
      status: 'invalid',
      fieldErrors: { acceptTerms: 'leads.errors.acceptTerms' },
    });
    expect(submit).not.toHaveBeenCalled();
    expect(deps.onCreated).not.toHaveBeenCalled();
  });

  it('takes a ticked box from a browser with or without JavaScript', async () => {
    for (const acceptTerms of ['on', 'true']) {
      const { deps, submit } = setup();
      await expect(submitLead(form({ ...filled, acceptTerms }), deps)).resolves.toEqual({
        status: 'success',
      });
      expect(submit).toHaveBeenCalledOnce();
    }
  });

  it('records the versions the server holds, never ones the form sends', async () => {
    const { deps, submit } = setup();
    await submitLead(
      form({
        ...ticked,
        termsVersion: 'terms-1999-01',
        privacyVersion: 'privacy-1999-01',
        accepted: 'terms-1999-01',
        p_terms_version: 'terms-1999-01',
      }),
      deps,
    );
    expect(submit.mock.calls[0]?.[0].accepted).toEqual(legal);
    expect(deps.onCreated).toHaveBeenCalledWith(expect.objectContaining({ accepted: legal }));
  });

  it('never emails a lead without the box ticked, even while the database is down', async () => {
    const { deps, submit, sendBackup } = setup(unavailable());
    const state = await submitLead(form(filled), deps);
    expect(state.status).toBe('invalid');
    expect(submit).not.toHaveBeenCalled();
    expect(sendBackup).not.toHaveBeenCalled();
  });

  it('never emails a form that failed validation, even while the database is down', async () => {
    const { deps, submit, sendBackup } = setup(unavailable());
    const state = await submitLead(form({ ...ticked, email: 'mary@example' }), deps);
    expect(state.status).toBe('invalid');
    expect(submit).not.toHaveBeenCalled();
    expect(sendBackup).not.toHaveBeenCalled();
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
        acceptTerms: 'leads.errors.acceptTerms',
      },
    });
  });

  it('never stores a form whose honeypot is filled in, and still says thank you', async () => {
    const { deps, submit, sendBackup } = setup(unavailable());
    await expect(
      submitLead(form({ ...ticked, website: 'https://spam.example' }), deps),
    ).resolves.toEqual({ status: 'success' });
    expect(submit).not.toHaveBeenCalled();
    // Even an invalid form: a bot learns nothing from the answer.
    await expect(submitLead(form({ website: 'x' }), deps)).resolves.toEqual({ status: 'success' });
    expect(sendBackup).not.toHaveBeenCalled();
  });

  it('never stores a form sent faster than a person can fill it in', async () => {
    const { deps, submit } = setup();
    const fast = form({
      ...ticked,
      startedAt: '1000000',
      submittedAt: String(1000000 + MIN_FILL_MS - 1),
    });
    await expect(submitLead(fast, deps)).resolves.toEqual({ status: 'success' });
    expect(submit).not.toHaveBeenCalled();

    const human = form({
      ...ticked,
      startedAt: '1000000',
      submittedAt: String(1000000 + MIN_FILL_MS),
    });
    await submitLead(human, deps);
    expect(submit).toHaveBeenCalledOnce();
  });

  it('treats a file where text belongs as an empty value', async () => {
    const { deps, submit } = setup();
    const data = form(ticked);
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

  it('gives back both boxes as ticked or not', () => {
    expect(readLeadValues(form({}))).toMatchObject({ acceptTerms: false, newsOptIn: false });
    expect(readLeadValues(form({ acceptTerms: 'on', newsOptIn: 'true' }))).toMatchObject({
      acceptTerms: true,
      newsOptIn: true,
    });
  });
});

describe('checkLeadForm', () => {
  it('gives the validated lead, in English unless told otherwise', () => {
    const checked = checkLeadForm(form(ticked));
    expect(checked).toEqual({
      status: 'valid',
      values: { ...filled, acceptTerms: true, newsOptIn: false },
      lead: {
        restaurantName: 'Bella Casa',
        contactName: 'Mary Example',
        email: 'mary@example.com',
        phone: '+14165550182',
        city: 'Toronto',
        acceptTerms: true,
        newsOptIn: false,
        locale: 'en',
      },
    });
    expect(checkLeadForm(form(ticked), 'fr')).toMatchObject({ lead: { locale: 'fr' } });
  });

  it('gives an error for each field that needs one, with what was typed', () => {
    expect(checkLeadForm(form({ ...filled, email: 'mary@' }))).toEqual({
      status: 'invalid',
      values: { ...filled, email: 'mary@', acceptTerms: false, newsOptIn: false },
      fieldErrors: { email: 'leads.errors.email', acceptTerms: 'leads.errors.acceptTerms' },
    });
  });
});

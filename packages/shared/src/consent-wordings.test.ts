import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  APP_PROMO_CONSENT_VERSIONS,
  appPromoConsentText,
  CONSENT_WORDING_VERSIONS,
  CONSENT_WORDINGS,
  consentWording,
  type ConsentWordingPurpose,
  offersConsent,
  PROMO_CONSENT_VERSIONS,
  promoConsentText,
} from './consent-wordings';

const purposes = Object.keys(CONSENT_WORDINGS) as ConsentWordingPurpose[];

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

describe('consent wordings', () => {
  it.each(purposes)('the %s statement only changes with a new version', (purpose) => {
    // If this fails, the text in copy/en.ts changed. Add a new version instead (see the
    // comment at the top of consent-wordings.ts).
    const wording = consentWording(purpose);
    expect(sha256(wording.text)).toBe(wording.sha256);
  });

  it('versions are unique and fit the database column', () => {
    const versions = Object.values(CONSENT_WORDINGS).map((entry) => entry.version);
    expect(new Set(versions).size).toBe(versions.length);
    for (const version of versions) expect(version).toMatch(/^[a-z0-9-]{1,40}$/);
  });

  it('exposes each version by purpose', () => {
    for (const purpose of purposes) {
      expect(CONSENT_WORDING_VERSIONS[purpose]).toBe(CONSENT_WORDINGS[purpose].version);
    }
  });

  it('the push statement says what is sent, by whom, and how to turn it off', () => {
    const { text, channel } = consentWording('push');
    expect(channel).toBe('push');
    expect(text).toMatch(/^Abar may send notifications/);
    expect(text).toMatch(/turn them off at any time/);
    expect(text).not.toMatch(/\{\w+\}/);
  });

  it('the offers box is one statement for texts and emails', () => {
    const sms = consentWording('promoSms');
    const email = consentWording('promoEmail');
    expect([sms.channel, email.channel]).toEqual(['sms', 'email']);
    expect(email.text).toBe(sms.text);
    expect(email.sha256).toBe(sms.sha256);
    expect(PROMO_CONSENT_VERSIONS).toEqual([sms.version, email.version]);
  });

  it('the offers box names the restaurant, how often, the cost and how to stop', () => {
    const { text } = consentWording('promoSms');
    expect(text.startsWith('{restaurant} may send me offers')).toBe(true);
    expect(text).toMatch(/no more than one message every 3 days/);
    expect(text).toMatch(/Message and data rates may apply/);
    expect(text).toMatch(/reply STOP or unsubscribe at any time/);
    expect(promoConsentText('Bella Casa')).toMatch(/^Bella Casa may send me offers/);
    expect(promoConsentText('Bella Casa')).not.toMatch(/\{\w+\}/);
    expect(promoConsentText('Café $& Co')).toMatch(/^Café \$& Co may send/);
  });

  it('the account screen has a statement for each channel, naming only that one', () => {
    const sms = offersConsent('sms', 'Bella Casa');
    expect(sms.version).toBe('offers-sms-2026-12');
    expect(sms.text).toMatch(/^Bella Casa may send me offers and news by text through Abar/);
    expect(sms.text).toMatch(/Message and data rates may apply. I can reply STOP at any time.$/);
    expect(sms.text).not.toMatch(/email|unsubscribe/);
    const email = offersConsent('email', 'Café $& Co');
    expect(email.version).toBe('offers-email-2026-12');
    expect(email.text).toMatch(/^Café \$& Co may send me offers and news by email through Abar/);
    expect(email.text).toMatch(/I can unsubscribe at any time.$/);
    expect(email.text).not.toMatch(/text|STOP|data rates/);
    for (const { text } of [sms, email]) {
      expect(text).toMatch(/no more than one message every 3 days/);
      expect(text).not.toMatch(/\{\w+\}/);
    }
    expect(consentWording('offersSms').channel).toBe('sms');
    expect(consentWording('offersEmail').channel).toBe('email');
  });

  it('offers by notification have a statement of their own, apart from the one about rewards', () => {
    const push = offersConsent('push', 'Bella Casa');
    expect(push.version).toBe('offers-push-2026-12');
    expect(consentWording('offersPush').channel).toBe('push');
    expect(push.text).toMatch(/^Bella Casa may send me offers and news by notification through/);
    expect(push.text).toMatch(/no more than one message every 3 days/);
    expect(push.text).toMatch(
      /turn them off at any time in my profile or in my phone's settings.$/,
    );
    expect(push.text).not.toMatch(/email|by text|STOP/);
  });

  it('the box in the app is one statement for notifications, texts and emails', () => {
    const box = (['promoAppPush', 'promoAppSms', 'promoAppEmail'] as const).map(consentWording);
    expect(box.map(({ channel }) => channel)).toEqual(['push', 'sms', 'email']);
    expect(APP_PROMO_CONSENT_VERSIONS).toEqual(box.map(({ version }) => version));
    expect(new Set(box.map(({ text }) => text)).size).toBe(1);
    const text = appPromoConsentText('Bella Casa');
    expect(text).toMatch(/^Bella Casa may send me offers and news by notification, text and email/);
    expect(text).toMatch(/no more than one message every 3 days/);
    expect(text).toMatch(/turn them off in my profile, reply STOP or unsubscribe at any time.$/);
    expect(text).not.toMatch(/\{\w+\}/);
  });

  it('the website asks for nothing it cannot take: notifications belong to the app', () => {
    expect(promoConsentText('Bella Casa')).not.toMatch(/notification/);
    expect(PROMO_CONSENT_VERSIONS).toHaveLength(2);
  });
});

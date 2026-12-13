/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { browserLanguageOf, deviceClassOf, leadAttribution, referrerHostOf } from './attribution';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID_PHONE =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const ANDROID_TABLET =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IPAD =
  'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const base = {
  pageUrl: undefined,
  referrer: undefined,
  userAgent: undefined,
  acceptLanguage: undefined,
  siteHost: 'abar.food',
};

describe('leadAttribution', () => {
  it('reads the campaign tags of the page, the referring site, the device and the language', () => {
    expect(
      leadAttribution({
        pageUrl:
          'https://abar.food/?utm_source=Instagram&utm_medium=social&utm_campaign=Spring%20Launch&utm_term=loyalty+app&utm_content=story-1&gclid=abc',
        referrer: 'l.instagram.com',
        userAgent: IPHONE,
        acceptLanguage: 'fr-CA,fr;q=0.9,en;q=0.8',
        siteHost: 'abar.food',
      }),
    ).toEqual({
      utmSource: 'instagram',
      utmMedium: 'social',
      utmCampaign: 'spring launch',
      utmTerm: 'loyalty app',
      utmContent: 'story-1',
      referrerHost: 'l.instagram.com',
      deviceClass: 'phone',
      browserLanguage: 'fr-ca',
    });
  });

  it('is empty when the request says nothing', () => {
    expect(leadAttribution(base)).toEqual({});
    expect(leadAttribution({ ...base, pageUrl: 'https://abar.food/opening-soon' })).toEqual({});
  });

  it('leaves out a campaign tag that does not fit, and never fails', () => {
    expect(
      leadAttribution({
        ...base,
        pageUrl:
          'https://abar.food/?utm_source=asha%40example.com&utm_medium=%20%20&utm_campaign=a%2Fb&utm_term=4165550123&utm_content=' +
          'x'.repeat(101),
      }),
    ).toEqual({});
    expect(leadAttribution({ ...base, pageUrl: 'not a url' })).toEqual({});
  });

  it("reads campaign tags only from a page on Abar's own site", () => {
    expect(
      leadAttribution({ ...base, pageUrl: 'https://example.com/?utm_source=elsewhere' }),
    ).toEqual({});
    expect(
      leadAttribution({ ...base, pageUrl: 'https://www.abar.food/?utm_source=google' }),
    ).toEqual({ utmSource: 'google' });
    expect(
      leadAttribution({
        ...base,
        siteHost: 'localhost:3000',
        pageUrl: 'http://localhost:3000/?utm_source=dev',
      }),
    ).toEqual({ utmSource: 'dev' });
  });

  it('keeps inner spaces once, and the characters a tag may hold', () => {
    expect(
      leadAttribution({
        ...base,
        pageUrl:
          'https://abar.food/?utm_campaign=%20Spring%20%20%20Sale%20&utm_source=google.ads~v2%2Btest_1',
      }),
    ).toEqual({ utmCampaign: 'spring sale', utmSource: 'google.ads~v2+test_1' });
  });

  it('ignores headers too long to be real', () => {
    expect(
      leadAttribution({
        ...base,
        pageUrl: `https://abar.food/?utm_source=google&pad=${'x'.repeat(2048)}`,
        userAgent: 'x'.repeat(2049),
        acceptLanguage: `en,${'x'.repeat(2048)}`,
      }),
    ).toEqual({});
  });
});

describe('referrerHostOf', () => {
  it('keeps the host name of another site, lowercased', () => {
    expect(referrerHostOf('www.Google.com', 'abar.food')).toBe('www.google.com');
    expect(referrerHostOf('com.google.android.gm', 'abar.food')).toBe('com.google.android.gm');
    expect(referrerHostOf('example.com.', 'abar.food')).toBe('example.com');
  });

  it("leaves out Abar's own site, addresses, IP addresses and anything not a host", () => {
    for (const value of [
      'abar.food',
      'dashboard.abar.food',
      'https://www.google.com/search?q=asha',
      '203.0.113.7',
      '[2001:db8::1]',
      'localhost',
      'asha@example.com',
      '',
      'a'.repeat(254),
      42,
      null,
      undefined,
    ]) {
      expect(referrerHostOf(value, 'abar.food')).toBeUndefined();
    }
  });
});

describe('deviceClassOf', () => {
  it.each([
    [IPHONE, 'phone'],
    [ANDROID_PHONE, 'phone'],
    [ANDROID_TABLET, 'tablet'],
    [IPAD, 'tablet'],
    [MAC, 'desktop'],
    [WINDOWS, 'desktop'],
  ] as const)('reads %s as %s', (userAgent, device) => {
    expect(deviceClassOf(userAgent)).toBe(device);
  });

  it('says nothing without a User-Agent', () => {
    expect(deviceClassOf(undefined)).toBeUndefined();
  });
});

describe('browserLanguageOf', () => {
  it('keeps the first language tag, lowercased', () => {
    expect(browserLanguageOf('fr-CA,fr;q=0.9')).toBe('fr-ca');
    expect(browserLanguageOf('en')).toBe('en');
    expect(browserLanguageOf('zh-Hant;q=1')).toBe('zh-hant');
  });

  it('leaves out anything that is not a language tag', () => {
    for (const value of ['*', 'fr_CA', 'english', 'en-US-x-private', '', undefined]) {
      expect(browserLanguageOf(value)).toBeUndefined();
    }
  });
});

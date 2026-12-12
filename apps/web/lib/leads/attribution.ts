import 'server-only';

/**
 * Where a lead came from and on what, stored with it (the `utm_*`, `referrer_host`,
 * `device_class` and `browser_language` columns of `restaurant_leads`). Shajeed asked for this
 * background data on 2026-12-12, with no new fields on the form.
 *
 * Every value is read from the request, never from what the person typed, and must fit the
 * pattern the database checks; anything else is left out, never an error. The privacy notice
 * says what is kept (`privacy.collectBody`).
 */

export type DeviceClass = 'phone' | 'tablet' | 'desktop';

export interface LeadAttribution {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  /** The host name of the site that sent the person to the page. */
  referrerHost?: string;
  deviceClass?: DeviceClass;
  /** The browser's first language, lowercased: `fr` or `fr-ca`. */
  browserLanguage?: string;
}

export interface AttributionSources {
  /**
   * The address of the page the form was sent from: the `Referer` header of the form's POST,
   * which carries the page's campaign tags (same origin, `strict-origin-when-cross-origin`).
   */
  pageUrl: string | null | undefined;
  /** What the form's script read from `document.referrer`. Absent without JavaScript. */
  referrer: FormDataEntryValue | null | undefined;
  userAgent: string | null | undefined;
  acceptLanguage: string | null | undefined;
  /** Abar's own domain (`abar.food`): a referrer on it is a visit, not a source. */
  siteHost: string;
}

const UTM_PARAMS = {
  utmSource: 'utm_source',
  utmMedium: 'utm_medium',
  utmCampaign: 'utm_campaign',
  utmTerm: 'utm_term',
  utmContent: 'utm_content',
} as const;

/** Mirrors the table's check: lowercase, no space at either end, at most 100 characters. */
const UTM_VALUE = /^[a-z0-9._~+-](?:[a-z0-9._~+ -]{0,98}[a-z0-9._~+-])?$/;
const HOST_NAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const LANGUAGE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/;
/** Longest input read at all, so an oversized header costs nothing. */
const MAX_INPUT = 2048;

function bounded(value: string | null | undefined): string | undefined {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_INPUT
    ? value
    : undefined;
}

/** Seven digits in a row could be a phone number: never kept. */
const PHONE_LIKE = /\d{7}/;

function utmValue(raw: string | null): string | undefined {
  if (raw === null) return undefined;
  const value = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  return UTM_VALUE.test(value) && !PHONE_LIKE.test(value) ? value : undefined;
}

function onSite(host: string, siteHost: string): boolean {
  const site = siteHost.toLowerCase();
  return host === site || host.endsWith(`.${site}`);
}

/** The campaign tags of a page on Abar's own site; another site's address says nothing. */
function campaignTags(pageUrl: string | undefined, siteHost: string): Partial<LeadAttribution> {
  if (pageUrl === undefined) return {};
  let url: URL;
  try {
    url = new URL(pageUrl);
  } catch {
    return {};
  }
  if (!onSite(url.host, siteHost)) return {};
  const params = url.searchParams;
  const tags: Partial<LeadAttribution> = {};
  for (const [key, param] of Object.entries(UTM_PARAMS) as [keyof typeof UTM_PARAMS, string][]) {
    const value = utmValue(params.get(param));
    if (value !== undefined) tags[key] = value;
  }
  return tags;
}

/** A host name that is a real domain and not Abar's own. */
export function referrerHostOf(value: unknown, siteHost: string): string | undefined {
  if (typeof value !== 'string' || value.length > 253) return undefined;
  const host = value.trim().toLowerCase().replace(/\.$/, '');
  if (!HOST_NAME.test(host) || onSite(host, siteHost)) return undefined;
  return host;
}

/**
 * Phone, tablet or desktop from a User-Agent. Tablets first: Android tablets leave out "Mobile".
 * iPads that present themselves as Macs read as desktop.
 */
export function deviceClassOf(userAgent: string | undefined): DeviceClass | undefined {
  if (userAgent === undefined) return undefined;
  if (/iPad|Tablet|PlayBook|Silk|Kindle|Android(?!.*Mobile)/i.test(userAgent)) return 'tablet';
  if (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(userAgent)) return 'phone';
  return 'desktop';
}

/** The first language of an Accept-Language header, lowercased, if it is a language tag. */
export function browserLanguageOf(acceptLanguage: string | undefined): string | undefined {
  const first = acceptLanguage?.split(',')[0]?.split(';')[0]?.trim().toLowerCase();
  if (first === undefined || first === '*') return undefined;
  return LANGUAGE.test(first) ? first : undefined;
}

export function leadAttribution(sources: AttributionSources): LeadAttribution {
  const attribution: LeadAttribution = {
    ...campaignTags(bounded(sources.pageUrl), sources.siteHost),
  };
  const referrerHost = referrerHostOf(sources.referrer, sources.siteHost);
  if (referrerHost !== undefined) attribution.referrerHost = referrerHost;
  const deviceClass = deviceClassOf(bounded(sources.userAgent));
  if (deviceClass !== undefined) attribution.deviceClass = deviceClass;
  const browserLanguage = browserLanguageOf(bounded(sources.acceptLanguage));
  if (browserLanguage !== undefined) attribution.browserLanguage = browserLanguage;
  return attribution;
}

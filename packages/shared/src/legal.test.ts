import { describe, expect, it } from 'vitest';

import {
  BUSINESS_DETAIL_FIELDS,
  BUSINESS_DETAILS,
  type CompleteBusinessDetails,
  completeBusinessDetails,
} from './business';
import { formatCopy } from './copy';
import { legalEn } from './copy/legal';
import { LEGAL_TEXT_SHA256, LEGAL_VERSIONS, type LegalDocument } from './legal';
import { sha256Hex } from './sha256';

const pages = Object.keys(LEGAL_VERSIONS) as LegalDocument[];

/** Copy that is not part of a page's text: its tab title and its "being finalised" view. */
const NOT_TEXT = new Set(['metaTitle', 'pendingTitle', 'pendingBody']);

function realDetails(): CompleteBusinessDetails {
  const details = completeBusinessDetails(BUSINESS_DETAILS);
  if (!details) throw new Error('The business details are incomplete (business.test.ts)');
  return details;
}

/**
 * A page's English text as the site publishes it, with the business details filled in, in a
 * fixed form. The details are part of it: a new address or privacy contact changes what a lead
 * accepts, just as a new sentence does.
 */
function pageText(page: LegalDocument, details: CompleteBusinessDetails = realDetails()): string {
  return JSON.stringify(
    Object.entries(legalEn[page])
      .filter(([key]) => !NOT_TEXT.has(key))
      .map(([key, template]) => [key, formatCopy(template, details)]),
  );
}

/** The business details a page's copy fills in. */
function detailsShown(page: LegalDocument) {
  return BUSINESS_DETAIL_FIELDS.filter((field) =>
    Object.values(legalEn[page]).some((template) => template.includes(`{${field}}`)),
  );
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

describe('legal versions', () => {
  it.each(pages)('the %s version names its page, a year and a month', (page) => {
    expect(LEGAL_VERSIONS[page]).toMatch(new RegExp(`^${page}-20\\d{2}-(0[1-9]|1[0-2])$`));
  });

  it('versions are short and unique, as the database stores them', () => {
    const versions = Object.values(LEGAL_VERSIONS);
    expect(new Set(versions).size).toBe(versions.length);
    for (const version of versions) expect(version).toMatch(/^[a-z0-9-]{1,40}$/);
  });

  it.each(pages)('the %s page is dated in the month of its version', (page) => {
    const [, year, month] = /-(\d{4})-(\d{2})$/.exec(LEGAL_VERSIONS[page]) ?? [];
    const monthName = MONTHS[Number(month) - 1];
    expect(monthName).toBeDefined();
    expect(legalEn[page].updated).toMatch(
      new RegExp(`^Last updated ${String(monthName)} ([1-9]|[12]\\d|3[01]), ${String(year)}\\.$`),
    );
  });

  it.each(pages)('the %s text only changes with a new version', (page) => {
    // If this fails, the page's text changed: its copy in copy/legal-en.ts, or a business detail it
    // shows (business.ts). Give the page a new version in legal.ts, a new `updated` date, and
    // add the new version's hash to LEGAL_TEXT_SHA256.
    expect(sha256Hex(pageText(page))).toBe(LEGAL_TEXT_SHA256[page][LEGAL_VERSIONS[page]]);
  });

  it('every hash belongs to a version of its own page', () => {
    for (const page of pages) {
      for (const [version, hash] of Object.entries(LEGAL_TEXT_SHA256[page])) {
        expect(version).toMatch(new RegExp(`^${page}-20\\d{2}-(0[1-9]|1[0-2])$`));
        expect(hash).toMatch(/^[0-9a-f]{64}$/);
      }
    }
  });

  it('the text excludes only the tab title and the "being finalised" view', () => {
    for (const page of pages) {
      const text = pageText(page);
      expect(text).toContain(legalEn[page].title);
      expect(text).toContain(legalEn[page].updated);
      expect(text).not.toContain(legalEn[page].pendingTitle);
    }
  });

  it.each(pages)('the %s text includes every business detail the page shows', (page) => {
    const details = realDetails();
    const shown = detailsShown(page);
    expect(shown.length).toBeGreaterThan(0);
    const text = pageText(page);
    expect(text).not.toMatch(/\{\w+\}/);
    for (const field of shown) {
      expect(text).toContain(details[field]);
      // A different detail is a different text, so it needs a new version.
      expect(pageText(page, { ...details, [field]: `${details[field]} (changed)` })).not.toBe(text);
    }
  });

  it('the terms show the company and how to reach it, and the notice also names the privacy contact', () => {
    expect(detailsShown('terms')).toEqual(['legalName', 'mailingAddress', 'contactEmail']);
    expect(detailsShown('privacy')).toEqual([...BUSINESS_DETAIL_FIELDS]);
  });
});

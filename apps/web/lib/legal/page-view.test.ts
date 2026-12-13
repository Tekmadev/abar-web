/** @vitest-environment node */
import { BUSINESS_DETAILS } from '@tekmadev/abar-shared/business';
import { describe, expect, it } from 'vitest';

import { legalPageBuild, legalPagesPublished, legalPageView } from './page-view';

const empty = { legalName: null, mailingAddress: null, contactEmail: null, privacyContact: null };
const complete = {
  legalName: 'Example Company Inc.',
  mailingAddress: '100 Example Street, Toronto, ON',
  contactEmail: 'hello@example.com',
  privacyContact: 'Privacy Officer',
};
const partial = { ...complete, mailingAddress: null, contactEmail: ' ' };
const partialDraft = {
  ...complete,
  mailingAddress: '[missing: mailingAddress]',
  contactEmail: '[missing: contactEmail]',
};

const publicSite = (leadForm: boolean, legalPages = false) => ({
  devPages: false,
  leadForm,
  legalPages,
});
const devPages = (leadForm: boolean, legalPages = false) => ({
  devPages: true,
  leadForm,
  legalPages,
});

describe('legalPageView', () => {
  describe('on the public site (no dev pages)', () => {
    it('publishes the page once the lead form is on and every detail is there', () => {
      expect(legalPageView(publicSite(true), complete)).toEqual({
        kind: 'page',
        draft: false,
        details: complete,
      });
    });

    it('says the page is being finalised while the lead form is off, even with every detail', () => {
      expect(legalPageView(publicSite(false), complete)).toEqual({ kind: 'pending' });
    });

    it('keeps the page published with ABAR_LEGAL_PAGES after the lead form goes off', () => {
      // The company still holds the leads: the notice and the terms they accepted stay up.
      for (const leadForm of [false, true]) {
        expect(legalPageView(publicSite(leadForm, true), complete)).toEqual({
          kind: 'page',
          draft: false,
          details: complete,
        });
      }
    });

    it('says the page is being finalised while a detail is missing, whatever the switches', () => {
      for (const leadForm of [true, false]) {
        for (const legalPages of [true, false]) {
          for (const details of [empty, partial]) {
            expect(legalPageView(publicSite(leadForm, legalPages), details)).toEqual({
              kind: 'pending',
            });
          }
        }
      }
    });
  });

  describe('in development and previews (dev pages on)', () => {
    it('shows the whole page with every detail, whatever the switch', () => {
      for (const leadForm of [true, false]) {
        expect(legalPageView(devPages(leadForm), complete)).toEqual({
          kind: 'page',
          draft: false,
          details: complete,
        });
      }
    });

    it('shows a draft with a marker for each missing detail, whatever the switch', () => {
      for (const leadForm of [true, false]) {
        expect(legalPageView(devPages(leadForm), partial)).toEqual({
          kind: 'page',
          draft: true,
          details: partialDraft,
        });
        expect(legalPageView(devPages(leadForm), empty)).toEqual({
          kind: 'page',
          draft: true,
          details: {
            legalName: '[missing: legalName]',
            mailingAddress: '[missing: mailingAddress]',
            contactEmail: '[missing: contactEmail]',
            privacyContact: '[missing: privacyContact]',
          },
        });
      }
    });
  });

  it('uses the real business details and this build by default', () => {
    // Tests run outside Vercel with NODE_ENV=test, where dev pages exist.
    expect(legalPageView()).toEqual({ kind: 'page', draft: false, details: BUSINESS_DETAILS });
  });
});

describe('legalPageBuild', () => {
  const env = {
    VERCEL_ENV: undefined,
    NODE_ENV: 'production',
    ABAR_ENABLE_DEV_PAGES: false,
    ABAR_LEAD_FORM: false,
    ABAR_LEGAL_PAGES: false,
  } as const;

  it('has no dev pages in Vercel production or a plain production build', () => {
    expect(legalPageBuild({ ...env, VERCEL_ENV: 'production' })).toEqual(publicSite(false));
    expect(
      legalPageBuild({ ...env, VERCEL_ENV: 'production', ABAR_ENABLE_DEV_PAGES: true }),
    ).toEqual(publicSite(false));
    expect(legalPageBuild(env)).toEqual(publicSite(false));
  });

  it('has dev pages on previews, in development and in builds that ask for them', () => {
    expect(legalPageBuild({ ...env, VERCEL_ENV: 'preview' })).toEqual(devPages(false));
    expect(legalPageBuild({ ...env, NODE_ENV: 'development' })).toEqual(devPages(false));
    expect(legalPageBuild({ ...env, ABAR_ENABLE_DEV_PAGES: true })).toEqual(devPages(false));
  });

  it('follows the lead form switch', () => {
    expect(legalPageBuild({ ...env, VERCEL_ENV: 'production', ABAR_LEAD_FORM: true })).toEqual(
      publicSite(true),
    );
    expect(legalPageBuild({ ...env, VERCEL_ENV: 'preview', ABAR_LEAD_FORM: true })).toEqual(
      devPages(true),
    );
  });

  it('follows the legal pages switch, apart from the lead form switch', () => {
    expect(legalPageBuild({ ...env, VERCEL_ENV: 'production', ABAR_LEGAL_PAGES: true })).toEqual(
      publicSite(false, true),
    );
    expect(
      legalPageBuild({
        ...env,
        VERCEL_ENV: 'production',
        ABAR_LEAD_FORM: true,
        ABAR_LEGAL_PAGES: true,
      }),
    ).toEqual(publicSite(true, true));
  });
});

describe('legalPagesPublished', () => {
  it('is true exactly when the pages show in full', () => {
    expect(legalPagesPublished(publicSite(false), complete)).toBe(false);
    expect(legalPagesPublished(publicSite(true), complete)).toBe(true);
    expect(legalPagesPublished(publicSite(false, true), complete)).toBe(true);
    expect(legalPagesPublished(publicSite(true, true), partial)).toBe(false);
    expect(legalPagesPublished(devPages(false), complete)).toBe(true);
    expect(legalPagesPublished(devPages(false), empty)).toBe(true);
  });
});

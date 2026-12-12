import {
  BUSINESS_DETAIL_FIELDS,
  BUSINESS_DETAILS,
  type BusinessDetailField,
  type BusinessDetails,
  completeBusinessDetails,
} from '@tekmadev/abar-shared/business';
import { t } from '@tekmadev/abar-shared/copy';

import { isDevPagesEnabled } from '@/lib/dev-pages';
import type { ServerEnv } from '@/lib/env/schema';
import { serverEnv } from '@/lib/env/server';

/** What a legal page (/privacy, /terms) shows. */
export type LegalPageView =
  | { kind: 'pending' }
  | { kind: 'page'; draft: boolean; details: Record<BusinessDetailField, string> };

/** What decides it, besides the business details. */
export interface LegalPageBuild {
  /** Dev pages exist (lib/dev-pages.ts): development, previews, and the e2e and Lighthouse builds. */
  devPages: boolean;
  /** ABAR_LEAD_FORM: the restaurant pre-sign-up form, which both pages describe, is switched on. */
  leadForm: boolean;
  /**
   * ABAR_LEGAL_PAGES: publish both pages whether or not the form is on. Set at go-live and kept,
   * so the notice and the terms that leads accepted stay published when the form goes off.
   */
  legalPages: boolean;
}

/** This build's settings. Static pages read them when they are built. */
export function legalPageBuild(
  env: Pick<
    ServerEnv,
    'VERCEL_ENV' | 'NODE_ENV' | 'ABAR_ENABLE_DEV_PAGES' | 'ABAR_LEAD_FORM' | 'ABAR_LEGAL_PAGES'
  > = serverEnv,
): LegalPageBuild {
  return {
    devPages: isDevPagesEnabled({
      vercelEnv: env.VERCEL_ENV,
      nodeEnv: env.NODE_ENV,
      flag: env.ABAR_ENABLE_DEV_PAGES,
    }),
    leadForm: env.ABAR_LEAD_FORM,
    legalPages: env.ABAR_LEGAL_PAGES,
  };
}

/**
 * What /privacy and /terms show, decided in this one place for both. They are legal text that
 * a lawyer has not reviewed yet, about a form that may not be live, so:
 * - the public site (a production build without dev pages) publishes them once every business
 *   detail is present and either the lead form is switched on or ABAR_LEGAL_PAGES is set, and
 *   otherwise says they are being finalised. Merging them therefore changes nothing on abar.food
 *   until the form goes on. ABAR_LEGAL_PAGES, set at go-live and kept, keeps them published
 *   after the form goes off: the company still holds the leads, and privacy law expects the
 *   notice and the privacy contact on its website (PIPEDA principle 4.8, Quebec Law 25 s.3.1
 *   and s.3.2);
 * - development and previews (dev pages on) always show them, with a `[missing: ...]` marker
 *   for each missing business detail, so they can be reviewed before they are published.
 */
export function legalPageView(
  build: LegalPageBuild = legalPageBuild(),
  details: Readonly<BusinessDetails> = BUSINESS_DETAILS,
): LegalPageView {
  const complete = completeBusinessDetails(details);
  if (!build.devPages) {
    return complete !== undefined && (build.leadForm || build.legalPages)
      ? { kind: 'page', draft: false, details: complete }
      : { kind: 'pending' };
  }
  if (complete !== undefined) return { kind: 'page', draft: false, details: complete };
  const filled = Object.fromEntries(
    BUSINESS_DETAIL_FIELDS.map((field) => {
      const value = details[field]?.trim();
      return [field, value === undefined || value === '' ? t('legal.missing', { field }) : value];
    }),
  ) as Record<BusinessDetailField, string>;
  return { kind: 'page', draft: true, details: filled };
}

/** Whether this build shows the legal pages in full, so other pages can link to them. */
export function legalPagesPublished(
  build: LegalPageBuild = legalPageBuild(),
  details: Readonly<BusinessDetails> = BUSINESS_DETAILS,
): boolean {
  return legalPageView(build, details).kind === 'page';
}

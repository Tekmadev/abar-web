/**
 * Versions of the legal pages on abar.food: the terms of use (`/terms`, copy `terms.*`) and the
 * privacy notice (`/privacy`, copy `privacy.*`). Whoever sends the restaurant pre-sign-up form
 * accepts the versions current at that moment, so a lead can record exactly what it agreed to.
 *
 * A page's text is its copy with the business details filled in (`business.ts`), as the site
 * publishes it. To change it, in the copy or in a business detail the page shows: give the page
 * a new version here (`<page>-<year>-<month>`), a matching "Last updated" date in its copy
 * (`terms.updated`, `privacy.updated`) and the new text's hash in `LEGAL_TEXT_SHA256`.
 * `legal.test.ts` fails until the version, the date and the text agree. Old versions stay valid
 * for the leads that accepted them.
 */
export const LEGAL_VERSIONS = {
  terms: 'terms-2026-12',
  privacy: 'privacy-2026-12',
} as const;

export type LegalDocument = keyof typeof LEGAL_VERSIONS;
export type LegalVersion = (typeof LEGAL_VERSIONS)[LegalDocument];

/**
 * SHA-256 of the published text of every version of each page (`legal.test.ts` says how the
 * text is put together). Keep the lines of old versions: leads that accepted them point here.
 *
 * Until `LEGAL_VERSIONS_IN_USE` is true, no lead has accepted anything, and a version's hash may
 * still change in place. After that, CI refuses a change to the hash of a version that is
 * already on the base branch (`scripts/check-versioned-text.mjs`).
 */
export const LEGAL_TEXT_SHA256: Readonly<Record<LegalDocument, Readonly<Record<string, string>>>> =
  {
    terms: {
      'terms-2026-12': '09bc00e295c071c977ee4620a84c9bce9ca470fc1e655d92778b65c0cbe456f0',
    },
    privacy: {
      'privacy-2026-12': 'd21a8726fa275cfc6188d791828e9224d6a7eda1fbaba8d81c7d780558313153',
    },
  };

/**
 * True once the lead form has gone live, so leads may have accepted the versions above. Set it
 * in the last pull request before the form is switched on (docs/RUNBOOK.md, "Turning it on, in
 * this order", step 6), and never set it back: CI refuses that too.
 */
export const LEGAL_VERSIONS_IN_USE = false;

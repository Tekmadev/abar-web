import type { CompleteBusinessDetails } from '@tekmadev/abar-shared/business';

/**
 * Fictional business details for dev pages that show the lead form. The real ones live in
 * packages/shared/src/business.ts.
 */
export const EXAMPLE_BUSINESS: CompleteBusinessDetails = {
  legalName: 'Example Company Inc.',
  mailingAddress: '100 Example Street, Toronto, ON',
  contactEmail: 'hello@example.com',
  privacyContact: 'Privacy Officer',
};

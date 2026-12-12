import {
  BUSINESS_DETAIL_FIELDS,
  type BusinessDetailField,
  type BusinessDetails,
  completeBusinessDetails,
} from '@tekmadev/abar-shared/business';
import { t } from '@tekmadev/abar-shared/copy';

export type PrivacyNotice =
  | { kind: 'pending' }
  | { kind: 'notice'; draft: boolean; details: Record<BusinessDetailField, string> };

/**
 * What /privacy shows. With every business detail present: the notice. Without them, the
 * public site says the notice is being finalised, while development builds and previews
 * (where dev pages exist) show the draft with a `[missing: ...]` marker for each gap.
 */
export function privacyNotice(
  details: Readonly<BusinessDetails>,
  { showDraft }: { showDraft: boolean },
): PrivacyNotice {
  const complete = completeBusinessDetails(details);
  if (complete) return { kind: 'notice', draft: false, details: complete };
  if (!showDraft) return { kind: 'pending' };
  const filled = Object.fromEntries(
    BUSINESS_DETAIL_FIELDS.map((field) => {
      const value = details[field]?.trim();
      return [field, value === undefined || value === '' ? t('privacy.missing', { field }) : value];
    }),
  ) as Record<BusinessDetailField, string>;
  return { kind: 'notice', draft: true, details: filled };
}

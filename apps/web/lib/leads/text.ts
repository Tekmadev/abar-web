import { t } from '@tekmadev/abar-shared/copy';

import type { LeadFieldErrorKey } from './state';

/**
 * Every string the lead form shows, read from the copy catalogue where the form is rendered
 * (the opening-soon page, on the server) and passed to it as props. The form's own code then
 * carries no copy of the catalogue, which keeps the opening-soon page inside its JavaScript
 * budget with the form on.
 */
export function leadFormText({ contactEmail }: { contactEmail: string }) {
  const errors: Record<LeadFieldErrorKey, string> = {
    'leads.errors.required': t('leads.errors.required'),
    'leads.errors.tooLong': t('leads.errors.tooLong'),
    'leads.errors.email': t('leads.errors.email'),
    'leads.errors.phone': t('leads.errors.phone'),
    'leads.errors.invalid': t('leads.errors.invalid'),
  };
  return {
    restaurantName: t('leads.restaurantName'),
    contactName: t('leads.contactName'),
    email: t('leads.email'),
    phone: t('leads.phone'),
    phoneHint: t('leads.phoneHint'),
    phonePrefix: t('fields.countryCodeCanada'),
    city: t('leads.city'),
    cityHint: t('leads.cityHint'),
    optional: t('common.optional'),
    honeypot: t('leads.honeypot'),
    privacyLink: t('leads.privacyLink'),
    submit: t('leads.submit'),
    submitting: t('leads.submitting'),
    loading: t('a11y.loading'),
    success: { title: t('leads.success.title'), body: t('leads.success.body') },
    invalid: { title: t('leads.invalid.title'), body: t('leads.invalid.body') },
    rateLimited: {
      title: t('leads.rateLimited.title'),
      body: t('leads.rateLimited.body', { contactEmail }),
    },
    error: { title: t('leads.error.title'), body: t('leads.error.body') },
    offline: { title: t('leads.offline.title'), body: t('leads.offline.body') },
    errors,
  };
}

export type LeadFormText = ReturnType<typeof leadFormText>;

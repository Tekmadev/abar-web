import { t } from '@tekmadev/abar-shared/copy';

import { PRIVACY_PATH, TERMS_PATH } from '@/lib/routing/prelaunch';

import type { LeadFieldErrorKey } from './state';

/** A piece of a sentence: plain text, or a link when it has an `href`. */
export interface TextPart {
  text: string;
  href?: string;
}

/** Marks where a link goes in a filled-in sentence; never part of the copy itself. */
const LINK = '\u0000';

/**
 * Splits a sentence into text and links, so the form can show it without the catalogue. The
 * sentence's placeholders become the links, wherever a language puts them.
 */
function withLinks<Name extends string>(
  fill: (marks: Record<Name, string>) => string,
  links: Record<Name, Required<TextPart>>,
): TextPart[] {
  const names = Object.keys(links) as Name[];
  const marks = Object.fromEntries(names.map((name) => [name, `${LINK}${name}${LINK}`])) as Record<
    Name,
    string
  >;
  return fill(marks)
    .split(LINK)
    .flatMap((part, index): TextPart[] => {
      // The split alternates: text at even places, a link's name at odd ones.
      if (index % 2 === 1) return [links[part as Name]];
      return part === '' ? [] : [{ text: part }];
    });
}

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
    'leads.errors.acceptTerms': t('leads.errors.acceptTerms'),
  };
  return {
    reveal: t('leads.reveal'),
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
    /** "I agree to the Terms and Privacy Notice.", with both links. */
    acceptTerms: withLinks((marks) => t('leads.acceptTerms.label', marks), {
      terms: { text: t('leads.acceptTerms.terms'), href: TERMS_PATH },
      privacy: { text: t('leads.acceptTerms.privacy'), href: PRIVACY_PATH },
    }),
    newTab: t('a11y.newTab'),
    submit: t('leads.submit'),
    submitting: t('leads.submitting'),
    loading: t('a11y.loading'),
    success: { title: t('leads.success.title'), body: t('leads.success.body') },
    invalid: { title: t('leads.invalid.title'), body: t('leads.invalid.body') },
    rateLimited: {
      title: t('leads.rateLimited.title'),
      body: t('leads.rateLimited.body', { contactEmail }),
    },
    error: { title: t('leads.error.title'), body: t('leads.error.body', { contactEmail }) },
    offline: { title: t('leads.offline.title'), body: t('leads.offline.body') },
    errors,
  };
}

export type LeadFormText = ReturnType<typeof leadFormText>;

import { en, t } from '@tekmadev/abar-shared/copy';
import { describe, expect, it } from 'vitest';

import { leadFormText } from './text';

const text = leadFormText({ contactEmail: 'hello@example.com' });

describe('leadFormText', () => {
  it('reads the form strings from the copy catalogue', () => {
    expect(text.restaurantName).toBe(t('leads.restaurantName'));
    expect(text.phonePrefix).toBe(t('fields.countryCodeCanada'));
    expect(text.optional).toBe(t('common.optional'));
    expect(text.success).toEqual({
      title: t('leads.success.title'),
      body: t('leads.success.body'),
    });
  });

  it('shows the form behind its button, and says which links open a new tab', () => {
    expect(text.reveal).toBe("I'm interested");
    expect(text.newTab).toBe(t('a11y.newTab'));
  });

  it('turns the terms sentence into text and two links, from the copy', () => {
    expect(text.acceptTerms).toEqual([
      { text: 'I agree to the ' },
      { text: 'Terms', href: '/terms' },
      { text: ' and ' },
      { text: 'Privacy Notice', href: '/privacy' },
      { text: '.' },
    ]);
    // Read together, it is the copy's sentence, word for word.
    expect(text.acceptTerms.map((part) => part.text).join('')).toBe(
      t('leads.acceptTerms.label', {
        terms: t('leads.acceptTerms.terms'),
        privacy: t('leads.acceptTerms.privacy'),
      }),
    );
  });

  it('has no separate privacy link any more: the box links to both pages', () => {
    expect(text).not.toHaveProperty('privacyLink');
  });

  it('has a message for every field error the server can send', () => {
    for (const key of Object.keys(en.leads.errors)) {
      const errorKey = `leads.errors.${key}` as keyof typeof text.errors;
      expect(text.errors[errorKey]).toBe(t(errorKey));
    }
  });

  it('says what to do when the form cannot take details, true for every limit', () => {
    // The same answer covers a busy visitor (minutes) and the daily caps (up to a day), and
    // can be caused by someone else: no "wait a few minutes", no "too many tries".
    expect(text.rateLimited.body).toContain('later today');
    expect(text.rateLimited.body).toContain('hello@example.com');
    expect(`${text.rateLimited.title} ${text.rateLimited.body}`).not.toMatch(/minute|tries/i);
  });

  it('gives an address to write to when sending fails, since nothing else keeps the details', () => {
    expect(text.error.body).toBe(t('leads.error.body', { contactEmail: 'hello@example.com' }));
    expect(text.error.body).toContain('hello@example.com');
  });
});

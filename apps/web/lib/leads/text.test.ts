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
});

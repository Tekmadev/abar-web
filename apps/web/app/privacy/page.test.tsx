import type * as Business from '@tekmadev/abar-shared/business';
import { t } from '@tekmadev/abar-shared/copy';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const details = {
  legalName: null as string | null,
  mailingAddress: null as string | null,
  contactEmail: null as string | null,
  privacyContact: null as string | null,
};
vi.mock('@tekmadev/abar-shared/business', async (importOriginal) => ({
  ...(await importOriginal<typeof Business>()),
  BUSINESS_DETAILS: details,
}));

const env = {
  VERCEL_ENV: undefined as 'production' | 'preview' | 'development' | undefined,
  NODE_ENV: 'production' as const,
  ABAR_ENABLE_DEV_PAGES: false,
};
vi.mock('@/lib/env/server', () => ({ serverEnv: env }));

const { default: PrivacyPage, metadata } = await import('./page');

afterEach(() => {
  Object.assign(details, {
    legalName: null,
    mailingAddress: null,
    contactEmail: null,
    privacyContact: null,
  });
  env.VERCEL_ENV = undefined;
});

describe('privacy page', () => {
  it('has its own title', () => {
    expect(metadata.title).toBe(t('privacy.metaTitle'));
  });

  it('says the notice is being finalised on the public site until the details are in', () => {
    env.VERCEL_ENV = 'production';
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('privacy.pendingTitle'));
    expect(screen.queryByText(/\[missing:/)).toBeNull();
  });

  it('shows the draft with markers for what is missing on previews', () => {
    env.VERCEL_ENV = 'preview';
    details.legalName = 'Example Company Inc.';
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('privacy.title'));
    expect(
      screen.getByText(/Example Company Inc\. handles personal information/),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/\[missing: contactEmail\]/).length).toBeGreaterThan(0);
  });

  it('shows the whole notice, with the business details, once they are in', () => {
    Object.assign(details, {
      legalName: 'Example Company Inc.',
      mailingAddress: '100 Example Street, Toronto, ON',
      contactEmail: 'hello@example.com',
      privacyContact: 'Privacy Officer',
    });
    render(<PrivacyPage />);
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    for (const heading of [
      'privacy.collectTitle',
      'privacy.useTitle',
      'privacy.providersTitle',
      'privacy.visitsTitle',
      'privacy.keepTitle',
      'privacy.rightsTitle',
      'privacy.contactTitle',
    ] as const) {
      expect(screen.getByRole('heading', { level: 2, name: t(heading) })).toBeInTheDocument();
    }
    expect(
      screen.getByText(/responsible for privacy at Example Company Inc\. is Privacy Officer/),
    ).toBeInTheDocument();
    expect(screen.getByText(t('privacy.complaintsBody'))).toBeInTheDocument();
    expect(screen.queryByText(/\[missing:/)).toBeNull();
    expect(screen.getByRole('link', { name: t('brand.name') })).toHaveAttribute('href', '/');
  });

  it('says that the form uses the IP address against spam, and how long the code from it is kept', () => {
    Object.assign(details, {
      legalName: 'Example Company Inc.',
      mailingAddress: '100 Example Street, Toronto, ON',
      contactEmail: 'hello@example.com',
      privacyContact: 'Privacy Officer',
    });
    render(<PrivacyPage />);
    const section = (title: string) =>
      screen.getByRole('heading', { level: 2, name: title }).closest('section');
    // lib/leads/submit.ts keeps an HMAC of the IP (IPv6 by /64) in lead_submission_attempts.
    expect(section(t('privacy.collectTitle'))).toHaveTextContent(/IP address/);
    expect(section(t('privacy.collectTitle'))).toHaveTextContent(/never the address itself/);
    // Rows go after two days at the next submission, and in the monthly clean-up (RUNBOOK).
    expect(section(t('privacy.keepTitle'))).toHaveTextContent(/IP address after two days/);
    expect(section(t('privacy.keepTitle'))).toHaveTextContent(/within a month/);
  });
});

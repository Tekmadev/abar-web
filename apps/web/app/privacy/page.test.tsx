import type * as Business from '@tekmadev/abar-shared/business';
import { formatCopy, t } from '@tekmadev/abar-shared/copy';
import { legalEn, tLegal } from '@tekmadev/abar-shared/copy/legal';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const fictional = {
  legalName: 'Example Company Inc.',
  mailingAddress: '100 Example Street, Toronto, ON',
  contactEmail: 'hello@example.com',
  privacyContact: 'Privacy Officer',
};
const details: Record<keyof typeof fictional, string | null> = { ...fictional };
vi.mock('@tekmadev/abar-shared/business', async (importOriginal) => ({
  ...(await importOriginal<typeof Business>()),
  BUSINESS_DETAILS: details,
}));

// The public site with the lead form on, unless a test says otherwise.
const live = {
  VERCEL_ENV: 'production' as 'production' | 'preview' | 'development' | undefined,
  NODE_ENV: 'production' as const,
  ABAR_ENABLE_DEV_PAGES: false,
  ABAR_LEAD_FORM: true,
  ABAR_LEGAL_PAGES: false,
};
const env = { ...live };
vi.mock('@/lib/env/server', () => ({ serverEnv: env }));

const { default: PrivacyPage, metadata } = await import('./page');

afterEach(() => {
  Object.assign(details, fictional);
  Object.assign(env, live);
});

const sectionTitles = [
  'privacy.collectTitle',
  'privacy.consentTitle',
  'privacy.useTitle',
  'privacy.providersTitle',
  'privacy.visitsTitle',
  'privacy.securityTitle',
  'privacy.keepTitle',
  'privacy.rightsTitle',
  'privacy.changesTitle',
  'privacy.contactTitle',
] as const;

function expectPending() {
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    tLegal('privacy.pendingTitle'),
  );
  expect(screen.getByText(tLegal('privacy.pendingBody'))).toBeInTheDocument();
  expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  expect(screen.queryByText(/Example Company Inc\./)).toBeNull();
  expect(screen.queryByText(/\[missing:/)).toBeNull();
  expect(screen.getByRole('link', { name: t('brand.name') })).toHaveAttribute('href', '/');
}

describe('privacy page', () => {
  it('has its own title', () => {
    expect(metadata.title).toBe(tLegal('privacy.metaTitle'));
  });

  it('shows the whole notice on the public site once the lead form is on', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(tLegal('privacy.title'));
    expect(screen.getByText(tLegal('privacy.updated'))).toBeInTheDocument();
    for (const heading of sectionTitles) {
      expect(screen.getByRole('heading', { level: 2, name: tLegal(heading) })).toBeInTheDocument();
    }
    expect(
      screen.getByText(/responsible for privacy at Example Company Inc\. is Privacy Officer/),
    ).toBeInTheDocument();
    expect(screen.getByText(tLegal('privacy.complaintsBody'))).toBeInTheDocument();
    expect(screen.queryByText(/\[missing:/)).toBeNull();
    expect(screen.getByRole('link', { name: t('brand.name') })).toHaveAttribute('href', '/');
  });

  it('shows every paragraph of the notice', () => {
    const { container } = render(<PrivacyPage />);
    const notOnThePage = new Set(['metaTitle', 'pendingTitle', 'pendingBody']);
    for (const [key, template] of Object.entries(legalEn.privacy)) {
      if (notOnThePage.has(key)) continue;
      expect(container.textContent, key).toContain(formatCopy(template, fictional));
    }
  });

  it('tells people what they can ask for, how fast and how to stop the news alone', () => {
    render(<PrivacyPage />);
    const rights = screen
      .getByRole('heading', { level: 2, name: tLegal('privacy.rightsTitle') })
      .closest('section');
    expect(rights).toHaveTextContent(/see the information we hold/);
    expect(rights).toHaveTextContent(/copy of it in a common format/);
    expect(rights).toHaveTextContent(/withdraw your consent at any time/);
    expect(rights).toHaveTextContent(/within 30 days/);
    expect(rights).toHaveTextContent(/stop only the news and offers/);
    expect(rights).toHaveTextContent(/hello@example\.com/);
  });

  it('names every service provider that handles visitor or form data', () => {
    render(<PrivacyPage />);
    const providers = screen
      .getByRole('heading', { level: 2, name: tLegal('privacy.providersTitle') })
      .closest('section');
    for (const name of ['Supabase', 'Vercel', 'Resend', 'PostHog', 'Sentry']) {
      expect(providers).toHaveTextContent(name);
    }
    expect(providers).toHaveTextContent(/outside Canada, including in the United States/);
  });

  it('names what the news and offers are about, as the news box does', () => {
    render(<PrivacyPage />);
    const use = screen
      .getByRole('heading', { level: 2, name: tLegal('privacy.useTitle') })
      .closest('section');
    expect(use).toHaveTextContent(/news and offers about Abar/);
  });

  it('points to the terms of use', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('link', { name: tLegal('privacy.termsLink') })).toHaveAttribute(
      'href',
      '/terms',
    );
  });

  it('says the notice is being finalised on the public site while the lead form is off', () => {
    env.ABAR_LEAD_FORM = false;
    render(<PrivacyPage />);
    expectPending();
  });

  it('keeps the notice published on the public site with ABAR_LEGAL_PAGES while the lead form is off', () => {
    Object.assign(env, { ABAR_LEAD_FORM: false, ABAR_LEGAL_PAGES: true });
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(tLegal('privacy.title'));
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(sectionTitles.length);
    expect(screen.queryByText(/\[missing:/)).toBeNull();
  });

  it('says the notice is being finalised on the public site while a detail is missing', () => {
    details.privacyContact = null;
    render(<PrivacyPage />);
    expectPending();
  });

  it('shows the whole notice on previews with the lead form off', () => {
    Object.assign(env, { VERCEL_ENV: 'preview', ABAR_LEAD_FORM: false });
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(tLegal('privacy.title'));
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(sectionTitles.length);
    expect(screen.queryByText(/\[missing:/)).toBeNull();
  });

  it('shows the draft with markers for what is missing on previews', () => {
    Object.assign(env, { VERCEL_ENV: 'preview', ABAR_LEAD_FORM: false });
    Object.assign(details, { mailingAddress: null, contactEmail: null, privacyContact: null });
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(tLegal('privacy.title'));
    expect(
      screen.getByText(/Example Company Inc\. handles personal information/),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/\[missing: contactEmail\]/).length).toBeGreaterThan(0);
  });

  it('reads well with the real business details', async () => {
    const real = await vi.importActual<typeof Business>('@tekmadev/abar-shared/business');
    Object.assign(details, real.BUSINESS_DETAILS);
    const { container } = render(<PrivacyPage />);
    const text = container.textContent;
    for (const value of Object.values(real.BUSINESS_DETAILS)) expect(text).toContain(value);
    // The legal name ends with a period: no sentence may end on it with a second one.
    expect(text).not.toContain('..');
  });

  it('says that the form uses the IP address against spam, and how long the code from it is kept', () => {
    render(<PrivacyPage />);
    const section = (title: string) =>
      screen.getByRole('heading', { level: 2, name: title }).closest('section');
    // lib/leads/submit.ts keeps an HMAC of the IP (IPv6 by /64) in lead_submission_attempts.
    expect(section(tLegal('privacy.collectTitle'))).toHaveTextContent(/IP address/);
    expect(section(tLegal('privacy.collectTitle'))).toHaveTextContent(/never the address itself/);
    // Rows go after two days at the next submission, and in the monthly clean-up (RUNBOOK).
    expect(section(tLegal('privacy.keepTitle'))).toHaveTextContent(/IP address after two days/);
    expect(section(tLegal('privacy.keepTitle'))).toHaveTextContent(/within a month/);
  });
});

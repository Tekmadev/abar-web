import type * as Business from '@tekmadev/abar-shared/business';
import { t } from '@tekmadev/abar-shared/copy';
import { tLegal } from '@tekmadev/abar-shared/copy/legal';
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

const { default: TermsPage, metadata } = await import('./page');

afterEach(() => {
  Object.assign(details, fictional);
  Object.assign(env, live);
});

const sectionTitles = [
  'terms.aboutTitle',
  'terms.formTitle',
  'terms.emailsTitle',
  'terms.detailsTitle',
  'terms.fairUseTitle',
  'terms.contentTitle',
  'terms.liabilityTitle',
  'terms.changesTitle',
  'terms.lawTitle',
  'terms.contactTitle',
] as const;

const section = (title: string) =>
  screen.getByRole('heading', { level: 2, name: title }).closest('section');

function expectPending() {
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(tLegal('terms.pendingTitle'));
  expect(screen.getByText(tLegal('terms.pendingBody'))).toBeInTheDocument();
  expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  expect(screen.queryByText(/Example Company Inc\./)).toBeNull();
  expect(screen.queryByText(/\[missing:/)).toBeNull();
  expect(screen.getByRole('link', { name: t('brand.name') })).toHaveAttribute('href', '/');
}

describe('terms page', () => {
  it('has its own title', () => {
    expect(metadata.title).toBe(tLegal('terms.metaTitle'));
  });

  it('shows the whole terms on the public site once the lead form is on', () => {
    render(<TermsPage />);
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(tLegal('terms.title'));
    expect(screen.getByText(tLegal('terms.updated'))).toBeInTheDocument();
    expect(screen.getByText(tLegal('terms.intro'))).toBeInTheDocument();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(sectionTitles.map((key) => tLegal(key)));
    expect(screen.queryByText(/\[missing:/)).toBeNull();
    expect(screen.getByRole('link', { name: t('brand.name') })).toHaveAttribute('href', '/');
  });

  it('is dated December 12, 2026', () => {
    render(<TermsPage />);
    expect(screen.getByText('Last updated December 12, 2026.')).toBeInTheDocument();
  });

  it('points to the privacy notice', () => {
    render(<TermsPage />);
    expect(screen.getByRole('link', { name: tLegal('terms.privacyLink') })).toHaveAttribute(
      'href',
      '/privacy',
    );
  });

  it('names the company behind Abar and how to reach it', () => {
    render(<TermsPage />);
    expect(section(tLegal('terms.aboutTitle'))).toHaveTextContent(
      /Example Company Inc\. makes Abar\./,
    );
    expect(section(tLegal('terms.aboutTitle'))).toHaveTextContent(
      /"we", "us" and "our" mean Example Company Inc\.,/,
    );
    // Owned by the company or used under licence (the fonts and icons are not its own).
    expect(section(tLegal('terms.contentTitle'))).toHaveTextContent(
      /Example Company Inc\. or its licensors own this site and its content/,
    );
    expect(section(tLegal('terms.contactTitle'))).toHaveTextContent(
      'email us at hello@example.com or write to us at 100 Example Street, Toronto, ON.',
    );
  });

  it('says what the form is and is not, and which emails follow it', () => {
    render(<TermsPage />);
    const form = section(tLegal('terms.formTitle'));
    expect(form).toHaveTextContent(/an invitation/);
    expect(form).toHaveTextContent(/does not create an account or buy anything/);
    expect(form).toHaveTextContent(/does not commit you or us to working together/);
    expect(form).toHaveTextContent(/no fee and no obligation for either of us/);
    expect(form).toHaveTextContent(/or not at all/);
    // Accepting the terms is itself an agreement: they never say the form makes no contract.
    expect(form).not.toHaveTextContent(/contract/);
    const emails = section(tLegal('terms.emailsTitle'));
    // The form emails only the Abar team (lib/leads/notify.ts); the invitation comes later.
    expect(emails).toHaveTextContent(
      /When Abar opens for restaurants, we email you your invitation, then messages to help you get started/,
    );
    expect(emails).not.toHaveTextContent(/When you send the form, we email/);
    expect(emails).toHaveTextContent(/The form asks for your consent to these emails/);
    expect(emails).toHaveTextContent(/service messages about your request/);
    expect(emails).toHaveTextContent(/changes to these terms or our privacy notice/);
    // A withdrawn lead is never contacted (RUNBOOK), so no message confirms a withdrawal.
    expect(emails).not.toHaveTextContent(/withdr/);
    expect(emails).toHaveTextContent(/news and offers about Abar only if you tick that box/);
    expect(section(tLegal('terms.lawTitle'))).toHaveTextContent(
      /laws of Ontario, and the federal laws of Canada that apply there/,
    );
  });

  it('says the terms are being finalised on the public site while the lead form is off', () => {
    env.ABAR_LEAD_FORM = false;
    render(<TermsPage />);
    expectPending();
  });

  it('keeps the terms published on the public site with ABAR_LEGAL_PAGES while the lead form is off', () => {
    Object.assign(env, { ABAR_LEAD_FORM: false, ABAR_LEGAL_PAGES: true });
    render(<TermsPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(tLegal('terms.title'));
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(sectionTitles.length);
    expect(screen.queryByText(/\[missing:/)).toBeNull();
  });

  it('says the terms are being finalised on the public site while a detail is missing', () => {
    details.contactEmail = ' ';
    render(<TermsPage />);
    expectPending();
  });

  it('shows the whole terms on previews with the lead form off', () => {
    Object.assign(env, { VERCEL_ENV: 'preview', ABAR_LEAD_FORM: false });
    render(<TermsPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(tLegal('terms.title'));
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(sectionTitles.length);
    expect(screen.queryByText(/\[missing:/)).toBeNull();
  });

  it('shows the draft with markers for what is missing in development', () => {
    Object.assign(env, { VERCEL_ENV: undefined, NODE_ENV: 'development', ABAR_LEAD_FORM: false });
    Object.assign(details, { legalName: null, mailingAddress: null });
    render(<TermsPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(tLegal('terms.title'));
    expect(section(tLegal('terms.aboutTitle'))).toHaveTextContent(
      /\[missing: legalName\] makes Abar/,
    );
    expect(section(tLegal('terms.contactTitle'))).toHaveTextContent(/\[missing: mailingAddress\]/);
  });

  it('reads well with the real business details', async () => {
    const real = await vi.importActual<typeof Business>('@tekmadev/abar-shared/business');
    Object.assign(details, real.BUSINESS_DETAILS);
    const { container } = render(<TermsPage />);
    const text = container.textContent;
    const { legalName, contactEmail, mailingAddress } = real.BUSINESS_DETAILS;
    for (const value of [legalName, contactEmail, mailingAddress]) expect(text).toContain(value);
    // The legal name ends with a period: no sentence may end on it with a second one.
    expect(text).not.toContain('..');
  });
});

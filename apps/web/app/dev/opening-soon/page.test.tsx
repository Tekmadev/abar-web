import { leadConsentWording } from '@tekmadev/abar-shared/consent';
import { t } from '@tekmadev/abar-shared/copy';
import { tLaunch } from '@tekmadev/abar-shared/copy/launch';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type * as LeadConfig from '@/lib/leads/config';
import type { LeadFormSetup } from '@/lib/leads/config';

import { EXAMPLE_BUSINESS } from '../example-business';

const leadFormSetup = vi.fn<() => LeadFormSetup | undefined>(() => undefined);
vi.mock('@/lib/leads/config', async (importOriginal) => ({
  ...(await importOriginal<typeof LeadConfig>()),
  leadFormSetup,
}));
vi.mock('@/lib/leads/action', () => ({ submitLeadAction: vi.fn() }));

const { default: OpeningSoonPreviewPage } = await import('./page');

/** Renders the page; with the lead form on, the page waits for the form's code to load. */
function renderPage() {
  return act(async () => {
    const view = render(<OpeningSoonPreviewPage />);
    await import('@/components/leads/lead-form');
    return view;
  });
}

afterEach(() => {
  leadFormSetup.mockReset();
  leadFormSetup.mockReturnValue(undefined);
});

describe('opening-soon preview with the lead form', () => {
  it('shows the opening-soon page with the form on, with fictional details while the switch is off', async () => {
    await renderPage();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(tLaunch('title'));
    const form = await screen.findByRole('form', { name: t('leads.heading') });
    expect(form.closest('section')).toHaveAttribute('id', 'restaurants');
    // Closed behind its button, as on abar.food: the page is checked as people will see it.
    expect(form.closest('details')?.open).toBe(false);
    expect(screen.getByText(t('leads.reveal')).tagName).toBe('SUMMARY');
    expect(
      screen.getByText(leadConsentWording('invite', EXAMPLE_BUSINESS).text),
    ).toBeInTheDocument();
  });

  it('links to the privacy notice and the terms at its foot, outside the closed form', async () => {
    // Tests run where dev pages exist, so the legal pages are published here.
    await renderPage();
    const footer = screen.getByRole('contentinfo');
    const privacy = screen.getByRole('link', { name: t('legal.privacyLink') });
    const terms = screen.getByRole('link', { name: t('legal.termsLink') });
    expect(footer).toContainElement(privacy);
    expect(footer).toContainElement(terms);
    expect(privacy).toHaveAttribute('href', '/privacy');
    expect(terms).toHaveAttribute('href', '/terms');
    expect(privacy.closest('details')).toBeNull();
  });

  it('shows the real form where the switch is on, so what is recorded matches what is shown', async () => {
    const real = {
      legalName: 'Another Example Ltd.',
      mailingAddress: '200 Example Avenue, Ottawa, ON',
      contactEmail: 'privacy@example.com',
      privacyContact: 'Privacy Lead',
    };
    leadFormSetup.mockReturnValue({
      consent: {
        invite: leadConsentWording('invite', real),
        news: leadConsentWording('news', real),
      },
      contactEmail: real.contactEmail,
      business: real,
    });
    await renderPage();
    await screen.findByRole('form', { name: t('leads.heading') });
    expect(screen.getByText(leadConsentWording('invite', real).text)).toBeInTheDocument();
    expect(screen.queryByText(leadConsentWording('invite', EXAMPLE_BUSINESS).text)).toBeNull();
  });
});

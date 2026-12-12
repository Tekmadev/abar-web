import { leadConsentWording } from '@tekmadev/abar-shared/consent';
import { t } from '@tekmadev/abar-shared/copy';
import { render, screen } from '@testing-library/react';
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

afterEach(() => {
  leadFormSetup.mockReset();
  leadFormSetup.mockReturnValue(undefined);
});

describe('opening-soon preview with the lead form', () => {
  it('shows the opening-soon page with the form on, with fictional details while the switch is off', async () => {
    render(<OpeningSoonPreviewPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('launch.title'));
    const form = await screen.findByRole('form', { name: t('leads.heading') });
    expect(form.closest('section')).toHaveAttribute('id', 'restaurants');
    expect(
      screen.getByText(leadConsentWording('invite', EXAMPLE_BUSINESS).text),
    ).toBeInTheDocument();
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
    });
    render(<OpeningSoonPreviewPage />);
    await screen.findByRole('form', { name: t('leads.heading') });
    expect(screen.getByText(leadConsentWording('invite', real).text)).toBeInTheDocument();
    expect(screen.queryByText(leadConsentWording('invite', EXAMPLE_BUSINESS).text)).toBeNull();
  });
});

import { leadConsentWording } from '@tekmadev/abar-shared/consent';
import { t } from '@tekmadev/abar-shared/copy';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { brandOgImage } from '@/lib/brand/metadata';
import type { LeadFormSetup } from '@/lib/leads/config';

const leadFormSetup = vi.fn<() => LeadFormSetup | undefined>(() => undefined);
vi.mock('@/lib/leads/config', () => ({ leadFormSetup }));
vi.mock('@/lib/leads/action', () => ({ submitLeadAction: vi.fn() }));

const { default: OpeningSoonPage, metadata } = await import('./page');

const business = {
  legalName: 'Example Company Inc.',
  mailingAddress: '100 Example Street, Toronto, ON',
  contactEmail: 'hello@example.com',
  privacyContact: 'Privacy Officer',
};

function switchLeadFormOn() {
  leadFormSetup.mockReturnValue({
    consent: {
      invite: leadConsentWording('invite', business),
      news: leadConsentWording('news', business),
    },
    contactEmail: business.contactEmail,
  });
}

afterEach(() => {
  leadFormSetup.mockReset();
  leadFormSetup.mockReturnValue(undefined);
});

describe('opening-soon page', () => {
  it('says the site is opening soon in a main landmark', () => {
    render(<OpeningSoonPage />);
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('launch.title'));
    expect(screen.getByText(t('launch.badge'))).toBeInTheDocument();
    expect(screen.getByText(t('launch.body'))).toBeInTheDocument();
  });

  it('signs off, and shows no Bengali text for now', () => {
    const { container } = render(<OpeningSoonPage />);
    expect(screen.getByText(t('launch.signoff'))).toBeInTheDocument();
    expect(container.querySelector('[lang="bn"]')).toBeNull();
    // Bengali script is U+0980 to U+09FF.
    expect(container.textContent).not.toMatch(/[\u0980-\u09FF]/);
    expect(container.textContent).not.toContain(t('brand.meaning'));
  });

  it('shows the Abar logo, and the Table sun as decoration', () => {
    const { container } = render(<OpeningSoonPage />);
    expect(screen.getByRole('img', { name: t('brand.name') })).toHaveAttribute(
      'src',
      '/brand/abar-logo-horizontal-color.svg',
    );
    const loader = container.querySelector('img[src="/brand/abar-loader-on-cream.svg"]');
    expect(loader).toHaveAttribute('alt', '');
    expect(loader?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('has no form while the restaurant lead form is switched off', () => {
    const { container } = render(<OpeningSoonPage />);
    expect(container.querySelector('form')).toBeNull();
    expect(screen.queryByRole('heading', { name: t('leads.heading') })).toBeNull();
  });

  it('shows the restaurant lead form when it is switched on, with its consent statements', async () => {
    switchLeadFormOn();
    const { container } = render(<OpeningSoonPage />);
    const heading = screen.getByRole('heading', { level: 2, name: t('leads.heading') });
    // The form's code loads on demand (lead-form-loader.tsx).
    const form = await screen.findByRole('form', { name: t('leads.heading') });
    expect(heading.closest('section')).toContainElement(form);
    // Without JavaScript the form posts to this anchor, so the result comes back on screen.
    expect(heading.closest('section')).toHaveAttribute('id', 'restaurants');
    expect(screen.getByRole('main')).toContainElement(form);
    expect(screen.getByText(leadConsentWording('invite', business).text)).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: leadConsentWording('news', business).text }),
    ).not.toBeChecked();
    // Still no Bengali text with the form on.
    expect(container.querySelector('[lang="bn"]')).toBeNull();
    expect(container.textContent).not.toMatch(/[\u0980-\u09FF]/);
  });

  it('has its own title and description, and the brand social image', () => {
    expect(metadata.title).toBe(t('launch.metaTitle'));
    expect(metadata.description).toBe(t('brand.tagline'));
    expect(metadata.openGraph?.images).toEqual([brandOgImage]);
  });
});

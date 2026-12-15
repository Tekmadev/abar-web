import { leadConsentWording } from '@tekmadev/abar-shared/consent';
import { en, t } from '@tekmadev/abar-shared/copy';
import { ABAR_INSTAGRAM_URL } from '@tekmadev/abar-shared/rules';
import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { brandOgImage } from '@/lib/brand/metadata';
import type { LeadFormSetup } from '@/lib/leads/config';

/** A footer link's name: its label where it has one (the Instagram icon), else its text. */
const linkName = (link: HTMLElement) => link.getAttribute('aria-label') ?? link.textContent;

const leadFormSetup = vi.fn<() => LeadFormSetup | undefined>(() => undefined);
vi.mock('@/lib/leads/config', () => ({ leadFormSetup }));
vi.mock('@/lib/leads/action', () => ({ submitLeadAction: vi.fn() }));
const legalPagesPublished = vi.fn(() => false);
vi.mock('@/lib/legal/page-view', () => ({ legalPagesPublished }));
vi.mock('@/lib/legal/copyright', () => ({
  siteCopyright: () => ({ year: '2031', legalName: 'Example Company Inc.' }),
}));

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
    business,
  });
}

/** Renders the page; with the lead form on, the page waits for the form's code to load. */
function renderPage() {
  return act(async () => {
    const view = render(<OpeningSoonPage />);
    await import('@/components/leads/lead-form');
    return view;
  });
}

/** The section a heading names; fails the test when there is none. */
function sectionOf(heading: HTMLElement): HTMLElement {
  const section = heading.closest('section');
  if (!section) throw new Error(`No section around "${heading.textContent}"`);
  return section;
}

afterEach(() => {
  leadFormSetup.mockReset();
  leadFormSetup.mockReturnValue(undefined);
  legalPagesPublished.mockReset();
  legalPagesPublished.mockReturnValue(false);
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

  it('tells restaurants why Abar, with every point under its own heading', () => {
    render(<OpeningSoonPage />);
    const heading = screen.getByRole('heading', {
      level: 2,
      name: t('launch.restaurants.title'),
    });
    const section = sectionOf(heading);
    expect(section).toHaveAccessibleName(t('launch.restaurants.title'));
    expect(section).toContainElement(screen.getByText(t('launch.restaurants.eyebrow')));
    const points = Object.values(en.launch.restaurants.points);
    expect(within(section).getAllByRole('listitem')).toHaveLength(points.length);
    for (const point of points) {
      expect(within(section).getByRole('heading', { level: 3, name: point.title })).toBeVisible();
      expect(within(section).getByText(point.body)).toBeInTheDocument();
    }
  });

  it('tells guests why Abar too, after the restaurants', () => {
    render(<OpeningSoonPage />);
    const heading = screen.getByRole('heading', { level: 2, name: t('launch.guests.title') });
    const section = sectionOf(heading);
    expect(section).toHaveAccessibleName(t('launch.guests.title'));
    expect(section).toContainElement(screen.getByText(t('launch.guests.eyebrow')));
    const points = Object.values(en.launch.guests.points);
    expect(within(section).getAllByRole('listitem')).toHaveLength(points.length);
    for (const point of points) {
      expect(within(section).getByRole('heading', { level: 3, name: point.title })).toBeVisible();
      expect(within(section).getByText(point.body)).toBeInTheDocument();
    }
    // Short on purpose: no point runs past a few words.
    for (const point of [...Object.values(en.launch.restaurants.points), ...points]) {
      expect(point.title.split(' ').length).toBeLessThanOrEqual(4);
      expect(point.body.split(' ').length).toBeLessThanOrEqual(6);
    }
  });

  it('reads restaurants first, then the form, then guests', async () => {
    switchLeadFormOn();
    await renderPage();
    const order = [
      t('launch.title'),
      t('launch.restaurants.title'),
      t('leads.heading'),
      t('launch.guests.title'),
    ].map((name) => screen.getByRole('heading', { name }));
    for (const [earlier, later] of order
      .slice(0, -1)
      .map((heading, index) => [heading, order[index + 1]])) {
      expect(later).toBeDefined();
      if (earlier && later) {
        expect(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
          Node.DOCUMENT_POSITION_FOLLOWING,
        );
      }
    }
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
    const { container } = await renderPage();
    const heading = screen.getByRole('heading', { level: 2, name: t('leads.heading') });
    // The form's code loads when the page renders the form (lead-form-loader.tsx).
    const form = await screen.findByRole('form', { name: t('leads.heading') });
    const section = heading.closest('section');
    expect(section).toContainElement(form);
    // Without JavaScript the form posts to this anchor, so the result comes back on screen.
    expect(section).toHaveAttribute('id', 'restaurants');
    expect(screen.getByRole('main')).toContainElement(form);
    // The section shows its intro and an "I'm interested" button; the form opens from there.
    expect(section).toContainElement(screen.getByText(t('leads.intro')));
    const reveal = screen.getByText(t('leads.reveal'));
    expect(reveal.tagName).toBe('SUMMARY');
    expect(reveal.closest('details')?.open).toBe(false);
    expect(reveal.closest('details')).toContainElement(form);
    expect(screen.getByText(leadConsentWording('invite', business).text)).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'I agree to the Terms and Privacy Notice.' }),
    ).toBeRequired();
    expect(
      screen.getByRole('checkbox', { name: leadConsentWording('news', business).text }),
    ).not.toBeChecked();
    expect(screen.queryByText('How we handle your information')).toBeNull();
    // Still no Bengali text with the form on.
    expect(container.querySelector('[lang="bn"]')).toBeNull();
    expect(container.textContent).not.toMatch(/[\u0980-\u09FF]/);
  });

  it('links to the privacy notice and the terms at its foot wherever they are published', async () => {
    legalPagesPublished.mockReturnValue(true);
    switchLeadFormOn();
    await renderPage();
    const footer = screen.getByRole('contentinfo');
    expect(
      within(footer)
        .getAllByRole('link')
        .map((link) => [linkName(link), link.getAttribute('href')]),
    ).toEqual([
      [t('social.instagram'), ABAR_INSTAGRAM_URL],
      [t('legal.privacyLink'), '/privacy'],
      [t('legal.termsLink'), '/terms'],
    ]);
    // Outside the form, so a visitor finds them without opening it.
    for (const link of footer.querySelectorAll('a')) {
      expect(link.closest('details')).toBeNull();
      expect(link).not.toHaveAttribute('target');
    }
  });

  it('names Abar in the form and the company behind it in the footer', async () => {
    legalPagesPublished.mockReturnValue(true);
    switchLeadFormOn();
    await renderPage();
    const form = await screen.findByRole('form', { name: t('leads.heading') });
    expect(form.textContent).not.toContain('Example Company Inc.');
    expect(form).toHaveTextContent(
      /emails from Abar \(100 Example Street, Toronto, ON, hello@example\.com\)/,
    );
    expect(screen.getByRole('contentinfo')).toHaveTextContent(
      '© 2031 Example Company Inc. · All rights reserved.',
    );
  });

  it('links to Abar on Instagram with the icon alone, named for screen readers', () => {
    render(<OpeningSoonPage />);
    const link = screen.getByRole('link', { name: t('social.instagram') });
    expect(link).toHaveAttribute('href', ABAR_INSTAGRAM_URL);
    expect(link.textContent).toBe('');
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('has no legal links where the pages are not published yet', () => {
    // The public site before go-live: the pages say they are being finalised.
    render(<OpeningSoonPage />);
    const footer = screen.getByRole('contentinfo');
    expect(
      within(footer)
        .getAllByRole('link')
        .map((link) => linkName(link)),
    ).toEqual([t('social.instagram')]);
    expect(screen.queryByText(/All rights reserved/)).toBeNull();
    expect(screen.queryByRole('link', { name: t('legal.privacyLink') })).toBeNull();
    expect(screen.queryByRole('link', { name: t('legal.termsLink') })).toBeNull();
  });

  it('has its own title and description, and the brand social image', () => {
    expect(metadata.title).toBe(t('launch.metaTitle'));
    expect(metadata.description).toBe(t('brand.tagline'));
    expect(metadata.openGraph?.images).toEqual([brandOgImage]);
  });
});

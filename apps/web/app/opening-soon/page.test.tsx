import { leadConsentWording } from '@tekmadev/abar-shared/consent';
import { t } from '@tekmadev/abar-shared/copy';
import { tLaunch } from '@tekmadev/abar-shared/copy/launch';
import { ABAR_INSTAGRAM_URL } from '@tekmadev/abar-shared/rules';
import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { brandOgImage } from '@/lib/brand/metadata';
import type { LeadFormSetup } from '@/lib/leads/config';

/** A picture's name, whether it is an image or a group of things shown as one. */
const imageName = (image: HTMLElement) =>
  image.getAttribute('aria-label') ?? image.getAttribute('alt');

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
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(tLaunch('title'));
    expect(screen.getByText(tLaunch('badge'))).toBeInTheDocument();
    expect(screen.getByText(tLaunch('body'))).toBeInTheDocument();
  });

  it('signs off, and shows no Bengali text for now', () => {
    const { container } = render(<OpeningSoonPage />);
    expect(screen.getByText(tLaunch('signoff'))).toBeInTheDocument();
    expect(container.querySelector('[lang="bn"]')).toBeNull();
    // Bengali script is U+0980 to U+09FF.
    expect(container.textContent).not.toMatch(/[\u0980-\u09FF]/);
  });

  it('shows what a guest gets: the pictures, and an example of the gift as one picture', () => {
    render(<OpeningSoonPage />);
    const section = sectionOf(
      screen.getByRole('heading', { level: 2, name: tLaunch('gift.title') }),
    );
    expect(section).toHaveAccessibleName(tLaunch('gift.title'));
    expect(within(section).getByText(tLaunch('gift.body'))).toBeInTheDocument();
    // The ticket is the real one, shown as an example: nothing in it is read on its own.
    expect(within(section).getAllByRole('img').map(imageName)).toEqual([
      tLaunch('pictures.scan'),
      'Free tiramisu, On your next visit, Your favourite spot',
      tLaunch('pictures.dessert'),
    ]);
    expect(
      within(section).getByText(tLaunch('gift.ticket.show')).closest('[aria-hidden="true"]'),
    ).not.toBeNull();
  });

  it('tells restaurants why Abar, with the form beside it', async () => {
    switchLeadFormOn();
    await renderPage();
    const heading = screen.getByRole('heading', {
      level: 2,
      name: tLaunch('restaurants.title'),
    });
    const section = sectionOf(heading);
    expect(section).toHaveAccessibleName(tLaunch('restaurants.title'));
    expect(within(section).getByText(tLaunch('restaurants.body'))).toBeInTheDocument();
    expect(within(section).getByRole('img', { name: tLaunch('pictures.owner') })).toBeVisible();
    expect(within(section).getByRole('form', { name: t('leads.heading') })).toBeInTheDocument();
  });

  it('takes owners from the opening straight to the form, when there is one', async () => {
    const { unmount } = render(<OpeningSoonPage />);
    expect(screen.queryByRole('link', { name: tLaunch('ownerAction') })).toBeNull();
    unmount();

    switchLeadFormOn();
    await renderPage();
    const link = screen.getByRole('link', { name: tLaunch('ownerAction') });
    const target = document.querySelector(link.getAttribute('href') ?? '');
    expect(target).toContainElement(screen.getByRole('form', { name: t('leads.heading') }));
  });

  it('reads the opening first, then the gift, then restaurants and their form', async () => {
    switchLeadFormOn();
    await renderPage();
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      tLaunch('title'),
      tLaunch('gift.title'),
      tLaunch('restaurants.title'),
      t('leads.heading'),
      tLaunch('about.title'),
      ...(['how', 'back', 'restaurant', 'when'] as const).map((key) =>
        tLaunch(`about.questions.${key}.question`),
      ),
    ]);
  });

  it('is told with pictures: few words, and no line runs long', () => {
    for (const title of [tLaunch('title'), tLaunch('gift.title'), tLaunch('restaurants.title')]) {
      expect(title.split(' ').length, title).toBeLessThanOrEqual(7);
    }
    for (const body of [
      tLaunch('body'),
      tLaunch('gift.body'),
      tLaunch('restaurants.body'),
      t('leads.intro'),
    ]) {
      expect(body.split(' ').length, body).toBeLessThanOrEqual(18);
    }
  });

  it("shows the Abar logo, then the mark's table, which the browser fetches before the rest", () => {
    render(<OpeningSoonPage />);
    expect(screen.getByRole('img', { name: t('brand.name') })).toHaveAttribute(
      'src',
      '/brand/abar-logo-horizontal-color.svg',
    );
    const table = screen.getByRole('img', { name: tLaunch('pictures.table') });
    expect(table).toHaveAttribute('fetchpriority', 'high');
    expect(table).not.toHaveAttribute('loading');
    for (const name of ['scan', 'dessert', 'owner'] as const) {
      expect(screen.getByRole('img', { name: tLaunch(`pictures.${name}`) })).toHaveAttribute(
        'loading',
        'lazy',
      );
    }
  });

  it('has no form while the restaurant lead form is switched off', () => {
    const { container } = render(<OpeningSoonPage />);
    expect(container.querySelector('form')).toBeNull();
    expect(screen.queryByRole('heading', { name: t('leads.heading') })).toBeNull();
  });

  it('shows the restaurant lead form when it is switched on, with its consent statements', async () => {
    switchLeadFormOn();
    const { container } = await renderPage();
    const heading = screen.getByRole('heading', { level: 3, name: t('leads.heading') });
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

  it('says what Abar is in search results and shared links, with the brand social image', () => {
    const title = `${t('brand.name')} · ${tLaunch('metaTitle')}`;
    expect(metadata.title).toEqual({ absolute: title });
    expect(metadata.description).toBe(tLaunch('metaDescription'));
    expect(metadata.openGraph).toMatchObject({ title, description: tLaunch('metaDescription') });
    expect(metadata.openGraph?.images).toEqual([brandOgImage]);
    // Search engines cut a title at about 60 characters and a description at about 160.
    expect(title.length).toBeLessThanOrEqual(60);
    expect(tLaunch('metaDescription').length).toBeLessThanOrEqual(160);
  });

  it('answers what Abar is, on the page itself, in words that need no script', () => {
    render(<OpeningSoonPage />);
    const section = sectionOf(
      screen.getByRole('heading', { level: 2, name: tLaunch('about.title') }),
    );
    expect(within(section).getByText(tLaunch('about.body'))).toBeVisible();
    const questions = within(section).getAllByRole('group');
    expect(questions.map((question) => question.querySelector('summary')?.textContent)).toEqual([
      tLaunch('about.questions.how.question'),
      tLaunch('about.questions.back.question'),
      tLaunch('about.questions.restaurant.question'),
      tLaunch('about.questions.when.question'),
    ]);
    // Closed at first, with the answer in the page for whoever reads its text.
    for (const question of questions) {
      expect(question).not.toHaveAttribute('open');
      expect(question.querySelector('p')?.textContent).toMatch(/\w.*\.$/);
    }
  });

  it('is one page for search engines, at abar.food', () => {
    expect(metadata.alternates?.canonical).toBe('/');
    expect(metadata.robots).toBeUndefined();
  });

  it('tells search engines who Abar is, without the name of the company behind it', () => {
    const { container } = render(<OpeningSoonPage />);
    const data = container.querySelector('script[type="application/ld+json"]')?.textContent ?? '';
    const { '@graph': graph } = JSON.parse(data) as { '@graph': { name: string }[] };
    expect(graph.map(({ name }) => name)).toEqual([t('brand.name'), t('brand.name')]);
    expect(data).not.toContain('Example Company');
    expect(data).not.toContain('Tekmadev');
  });
});

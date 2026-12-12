import { t } from '@tekmadev/abar-shared/copy';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { type LeadFormText, leadFormText } from '@/lib/leads/text';

import { LeadFormView } from './lead-form-view';

const text = leadFormText({ contactEmail: 'hello@example.com' });

const consent = {
  invite: 'By sending this form, you agree to an invitation from Example Company Inc.',
  news: 'Also email me news from Example Company Inc.',
};

const values = {
  restaurantName: 'Bella Casa',
  contactName: '',
  email: 'mary@example',
  phone: '416555',
  city: 'Toronto',
  acceptTerms: true,
  newsOptIn: true,
};

const TERMS_NAME = 'I agree to the Terms and Privacy Notice.';

function details(container: HTMLElement) {
  const element = container.querySelector('details');
  if (!element) throw new Error('No details element');
  return element;
}

describe('LeadFormView', () => {
  it('starts closed, behind an "I\'m interested" button that shows the form', async () => {
    const { container } = render(
      <LeadFormView text={text} consent={consent} state={{ status: 'idle' }} />,
    );
    const reveal = screen.getByText(t('leads.reveal'));
    expect(reveal.tagName).toBe('SUMMARY');
    // A native disclosure: it works without JavaScript, with Enter and Space, and tells screen
    // readers whether it is expanded.
    expect(reveal.parentElement).toBe(details(container));
    expect(details(container).open).toBe(false);
    expect(details(container).querySelector('form')).not.toBeNull();
    await userEvent.click(reveal);
    expect(details(container).open).toBe(true);
  });

  it("makes the button as big as the kit's large button, with the focus ring", () => {
    render(<LeadFormView text={text} consent={consent} state={{ status: 'idle' }} />);
    const reveal = screen.getByText(t('leads.reveal'));
    expect(reveal).toHaveClass('h-button-lg', 'w-full', 'focus-visible:focus-ring', 'list-none');
    expect(reveal.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it.each([
    ['invalid', { status: 'invalid', values, fieldErrors: {} }],
    ['rate_limited', { status: 'rate_limited', values }],
    ['error', { status: 'error', values }],
    ['offline', { status: 'offline' }],
  ] as const)('is open when there is a result to show (%s)', (_name, state) => {
    const { container } = render(<LeadFormView text={text} consent={consent} state={state} />);
    expect(details(container).open).toBe(true);
  });

  it('can start open', () => {
    const { container } = render(
      <LeadFormView text={text} consent={consent} state={{ status: 'idle' }} defaultOpen />,
    );
    expect(details(container).open).toBe(true);
  });

  it('tells its caller when it is shown or hidden', async () => {
    const opened: boolean[] = [];
    render(
      <LeadFormView
        text={text}
        consent={consent}
        state={{ status: 'idle' }}
        onToggle={(event) => opened.push(event.currentTarget.open)}
      />,
    );
    await userEvent.click(screen.getByText(t('leads.reveal')));
    await userEvent.click(screen.getByText(t('leads.reveal')));
    await vi.waitFor(() => {
      expect(opened).toEqual([true, false]);
    });
  });

  it('asks for the restaurant, the contact and an email, with phone and city optional', () => {
    render(<LeadFormView text={text} consent={consent} state={{ status: 'idle' }} defaultOpen />);
    expect(screen.getByLabelText(t('leads.restaurantName'))).toBeRequired();
    expect(screen.getByLabelText(t('leads.contactName'))).toBeRequired();
    const email = screen.getByLabelText(t('leads.email'));
    expect(email).toBeRequired();
    expect(email).toHaveAttribute('type', 'email');
    expect(email).toHaveAttribute('autocomplete', 'email');
    const phone = screen.getByLabelText(`${t('leads.phone')} (${t('common.optional')})`);
    expect(phone).not.toBeRequired();
    expect(phone).toHaveAccessibleDescription(`+1 ${t('leads.phoneHint')}`);
    expect(
      screen.getByLabelText(`${t('leads.city')} (${t('common.optional')})`),
    ).toHaveAccessibleDescription(t('leads.cityHint'));
  });

  it('keeps the news box unticked by default, as its own choice', () => {
    render(<LeadFormView text={text} consent={consent} state={{ status: 'idle' }} defaultOpen />);
    const news = screen.getByRole('checkbox', { name: consent.news });
    expect(news).not.toBeChecked();
    expect(news).not.toBeRequired();
  });

  it('asks the person to accept the terms and the privacy notice with a required, unticked box', async () => {
    render(<LeadFormView text={text} consent={consent} state={{ status: 'idle' }} defaultOpen />);
    const box = screen.getByRole('checkbox', { name: TERMS_NAME });
    expect(box.tagName).toBe('INPUT');
    expect(box).toHaveAttribute('name', 'acceptTerms');
    expect(box).toBeRequired();
    expect(box).not.toBeChecked();
    // Said outright: without it, Chromium reads the required, unticked box as invalid before
    // the person has sent anything.
    expect(box).toHaveAttribute('aria-invalid', 'false');
    // Clicking the words ticks it, as with the news box.
    await userEvent.click(screen.getByText('I agree to the', { exact: false }));
    expect(box).toBeChecked();
  });

  it('links the box to the terms and the privacy notice, each in a new tab that says so', () => {
    const { container } = render(
      <LeadFormView text={text} consent={consent} state={{ status: 'idle' }} defaultOpen />,
    );
    const label = container.querySelector('label[for="lead-accept-terms"]');
    if (!(label instanceof HTMLElement)) throw new Error('No label for the terms box');
    const links = within(label).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      [t('leads.acceptTerms.terms'), '/terms'],
      [t('leads.acceptTerms.privacy'), '/privacy'],
    ]);
    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('rel')?.split(' ')).toContain('noopener');
      // Said to screen readers, and kept out of the box's name.
      expect(link).toHaveAccessibleDescription(t('a11y.newTab'));
    }
    const newTab = container.querySelector(`#${links[0]?.getAttribute('aria-describedby') ?? ''}`);
    expect(newTab).toHaveAttribute('hidden');
    expect(label.contains(newTab)).toBe(false);
  });

  it('shows the boxes in order: terms, then news, then the statement by the send button', () => {
    const { container } = render(
      <LeadFormView text={text} consent={consent} state={{ status: 'idle' }} defaultOpen />,
    );
    const order = [
      screen.getByRole('checkbox', { name: TERMS_NAME }),
      screen.getByRole('checkbox', { name: consent.news }),
      screen.getByText(consent.invite),
      screen.getByRole('button', { name: t('leads.submit') }),
    ];
    for (let i = 1; i < order.length; i += 1) {
      const before = order[i - 1];
      const after = order[i];
      if (!before || !after) throw new Error('Missing element');
      expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(container.querySelector('form')?.contains(order[3] ?? null)).toBe(true);
  });

  it('makes the news box a native checkbox, so it can be ticked without JavaScript', async () => {
    render(<LeadFormView text={text} consent={consent} state={{ status: 'idle' }} defaultOpen />);
    const box = screen.getByRole('checkbox', { name: consent.news });
    expect(box.tagName).toBe('INPUT');
    expect(box).toHaveAttribute('type', 'checkbox');
    expect(box).toHaveAttribute('name', 'newsOptIn');
    // The whole card is the target, not only the box.
    await userEvent.click(screen.getByText(consent.news));
    expect(box).toBeChecked();
  });

  it('shows only the strings it is given, so its code needs no copy catalogue', () => {
    // Every string marked, except the links' addresses.
    const marked = (node: unknown): unknown => {
      if (typeof node === 'string') return `[${node}]`;
      if (Array.isArray(node)) return node.map(marked);
      return Object.fromEntries(
        Object.entries(node as Record<string, unknown>).map(([key, value]) => [
          key,
          key === 'href' ? value : marked(value),
        ]),
      );
    };
    render(
      <LeadFormView
        text={marked(text) as LeadFormText}
        consent={consent}
        state={{ status: 'rate_limited', values }}
      />,
    );
    expect(screen.getByLabelText(`[${t('leads.restaurantName')}]`)).toBeRequired();
    expect(
      screen.getByLabelText(`[${t('leads.phone')}] ([${t('common.optional')}])`),
    ).toHaveAccessibleDescription(`[+1] [${t('leads.phoneHint')}]`);
    expect(screen.getByRole('button', { name: `[${t('leads.submit')}]` })).toBeInTheDocument();
    expect(screen.getByText(`[${t('leads.rateLimited.title')}]`)).toBeInTheDocument();
    expect(screen.getByText(`[${t('leads.reveal')}]`).tagName).toBe('SUMMARY');
    expect(screen.getByRole('link', { name: `[${t('leads.acceptTerms.terms')}]` })).toHaveAttribute(
      'href',
      '/terms',
    );
    expect(
      screen.getByRole('link', { name: `[${t('leads.acceptTerms.privacy')}]` }),
    ).toHaveAccessibleDescription(`[${t('a11y.newTab')}]`);
  });

  it('keeps the start time JavaScript wrote into the form, whatever re-renders it', () => {
    const { container, rerender } = render(
      <LeadFormView text={text} consent={consent} state={{ status: 'idle' }} />,
    );
    const startedAt = container.querySelector<HTMLInputElement>('input[name="startedAt"]');
    if (!startedAt) throw new Error('No start time field');
    // Server-rendered without a value, so a form sent before JavaScript runs sends none.
    expect(startedAt).not.toHaveAttribute('value');
    startedAt.value = '1765000000000';
    rerender(<LeadFormView text={text} consent={consent} state={{ status: 'idle' }} pending />);
    rerender(
      <LeadFormView
        text={text}
        consent={consent}
        state={{ status: 'invalid', values, fieldErrors: { contactName: 'leads.errors.required' } }}
      />,
    );
    expect(container.querySelector('input[name="startedAt"]')).toBe(startedAt);
    expect(startedAt.value).toBe('1765000000000');
  });

  it('shows the consent statement right above the button, which it describes', () => {
    render(<LeadFormView text={text} consent={consent} state={{ status: 'idle' }} defaultOpen />);
    const submit = screen.getByRole('button', { name: t('leads.submit') });
    expect(submit).toHaveAttribute('type', 'submit');
    expect(submit).toHaveAccessibleDescription(consent.invite);
    expect(screen.getByText(consent.invite).nextElementSibling).toBe(submit);
    // The terms box links to both pages; no separate privacy link is left.
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/terms',
      '/privacy',
    ]);
  });

  it('hides the honeypot from people and keeps it out of the tab order', () => {
    const { container } = render(
      <LeadFormView text={text} consent={consent} state={{ status: 'idle' }} />,
    );
    const honeypot = container.querySelector('input[name="website"]');
    expect(honeypot).toHaveAttribute('tabindex', '-1');
    expect(honeypot).toHaveAttribute('autocomplete', 'off');
    expect(honeypot?.closest('[aria-hidden="true"]')).toHaveClass('sr-only');
    expect(screen.queryByRole('textbox', { name: t('leads.honeypot') })).toBeNull();
    // Labelled all the same, for tools that check every input.
    expect(container.querySelector('label[for="lead-website"]')).toHaveTextContent(
      t('leads.honeypot'),
    );
    expect(container.querySelector('input[name="startedAt"]')).toHaveAttribute('type', 'hidden');
  });

  it('marks each field that needs another look and keeps what was typed', () => {
    render(
      <LeadFormView
        text={text}
        consent={consent}
        state={{
          status: 'invalid',
          values,
          fieldErrors: { contactName: 'leads.errors.required', email: 'leads.errors.email' },
        }}
      />,
    );
    expect(screen.getAllByRole('status')[0]).toHaveTextContent(t('leads.invalid.title'));
    const contact = screen.getByLabelText(t('leads.contactName'));
    expect(contact).toHaveAttribute('aria-invalid', 'true');
    expect(contact).toHaveAccessibleDescription(t('leads.errors.required'));
    expect(screen.getByLabelText(t('leads.email'))).toHaveAccessibleDescription(
      t('leads.errors.email'),
    );
    expect(screen.getByLabelText(t('leads.restaurantName'))).toHaveValue('Bella Casa');
    expect(screen.getByLabelText(t('leads.restaurantName'))).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('checkbox', { name: consent.news })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: TERMS_NAME })).toBeChecked();
  });

  it('ties the error to the terms box when it was not ticked', () => {
    render(
      <LeadFormView
        text={text}
        consent={consent}
        state={{
          status: 'invalid',
          values: { ...values, acceptTerms: false },
          fieldErrors: { acceptTerms: 'leads.errors.acceptTerms' },
        }}
      />,
    );
    const box = screen.getByRole('checkbox', { name: TERMS_NAME });
    expect(box).not.toBeChecked();
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAccessibleDescription(t('leads.errors.acceptTerms'));
    // Shown with an icon, never color alone.
    const error = screen.getByText(t('leads.errors.acceptTerms')).closest('p');
    expect(error?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('checkbox', { name: consent.news })).toHaveAttribute(
      'aria-invalid',
      'false',
    );
  });

  it.each([
    ['rate_limited', 'status', 'leads.rateLimited.title'],
    ['error', 'alert', 'leads.error.title'],
    ['offline', 'status', 'leads.offline.title'],
  ] as const)('explains a %s problem and keeps the form', (status, role, title) => {
    render(
      <LeadFormView
        text={text}
        consent={consent}
        state={status === 'rate_limited' ? { status, values } : { status }}
      />,
    );
    expect(screen.getAllByRole(role).some((node) => node.textContent.includes(t(title)))).toBe(
      true,
    );
    expect(screen.getByRole('button', { name: t('leads.submit') })).toBeEnabled();
  });

  it('blocks a second submit while sending, and says it is sending', () => {
    const { container } = render(
      <LeadFormView text={text} consent={consent} state={{ status: 'idle' }} pending />,
    );
    const submit = container.querySelector('button[type="submit"]');
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelector('form')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(t('leads.submitting'));
  });

  it('replaces the form with a thank-you once sent', () => {
    const { container } = render(
      <LeadFormView text={text} consent={consent} state={{ status: 'success' }} />,
    );
    expect(container.querySelector('form')).toBeNull();
    // Nothing left to open.
    expect(container.querySelector('details')).toBeNull();
    expect(screen.queryByText(t('leads.reveal'))).toBeNull();
    expect(screen.getByRole('heading', { name: t('leads.success.title') })).toBeInTheDocument();
    expect(screen.getByText(t('leads.success.body')).parentElement).toHaveAttribute(
      'tabindex',
      '-1',
    );
  });
});

import { t } from '@tekmadev/abar-shared/copy';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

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
  newsOptIn: true,
};

describe('LeadFormView', () => {
  it('asks for the restaurant, the contact and an email, with phone and city optional', () => {
    render(<LeadFormView text={text} consent={consent} state={{ status: 'idle' }} />);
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
    render(<LeadFormView text={text} consent={consent} state={{ status: 'idle' }} />);
    expect(screen.getByRole('checkbox', { name: consent.news })).not.toBeChecked();
  });

  it('makes the news box a native checkbox, so it can be ticked without JavaScript', async () => {
    render(<LeadFormView text={text} consent={consent} state={{ status: 'idle' }} />);
    const box = screen.getByRole('checkbox', { name: consent.news });
    expect(box.tagName).toBe('INPUT');
    expect(box).toHaveAttribute('type', 'checkbox');
    expect(box).toHaveAttribute('name', 'newsOptIn');
    // The whole card is the target, not only the box.
    await userEvent.click(screen.getByText(consent.news));
    expect(box).toBeChecked();
  });

  it('shows only the strings it is given, so its code needs no copy catalogue', () => {
    const marked = (node: unknown): unknown =>
      typeof node === 'string'
        ? `[${node}]`
        : Object.fromEntries(
            Object.entries(node as Record<string, unknown>).map(([key, value]) => [
              key,
              marked(value),
            ]),
          );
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
    expect(screen.getByRole('link', { name: `[${t('leads.privacyLink')}]` })).toBeInTheDocument();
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

  it('shows the consent statement by the button, linked to the privacy notice', () => {
    render(<LeadFormView text={text} consent={consent} state={{ status: 'idle' }} />);
    const submit = screen.getByRole('button', { name: t('leads.submit') });
    expect(submit).toHaveAttribute('type', 'submit');
    expect(submit).toHaveAccessibleDescription(`${consent.invite} ${t('leads.privacyLink')}`);
    expect(screen.getByRole('link', { name: t('leads.privacyLink') })).toHaveAttribute(
      'href',
      '/privacy',
    );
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
    expect(screen.getByRole('heading', { name: t('leads.success.title') })).toBeInTheDocument();
    expect(screen.getByText(t('leads.success.body')).parentElement).toHaveAttribute(
      'tabindex',
      '-1',
    );
  });
});

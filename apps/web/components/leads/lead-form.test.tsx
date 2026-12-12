import { t } from '@tekmadev/abar-shared/copy';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LeadFormState } from '@/lib/leads/state';
import { leadFormText } from '@/lib/leads/text';

const submitLeadAction =
  vi.fn<(previous: LeadFormState, formData: FormData) => Promise<LeadFormState>>();
vi.mock('@/lib/leads/action', () => ({ submitLeadAction }));

const { LeadForm } = await import('./lead-form');

const consent = { invite: 'Invite wording.', news: 'News wording.' };
const text = leadFormText({ contactEmail: 'hello@example.com' });

async function fillRequired() {
  await userEvent.type(screen.getByLabelText(t('leads.restaurantName')), 'Bella Casa');
  await userEvent.type(screen.getByLabelText(t('leads.contactName')), 'Mary Example');
  await userEvent.type(screen.getByLabelText(t('leads.email')), 'mary@example.com');
}

function sentForm(index = 0): FormData {
  const call = submitLeadAction.mock.calls[index];
  if (!call) throw new Error(`The action was not called ${String(index + 1)} times`);
  return call[1];
}

let online = true;
beforeEach(() => {
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
});

afterEach(() => {
  submitLeadAction.mockReset();
});

describe('LeadForm', () => {
  it('records when the page started, so the server can tell people from bots', () => {
    const { container } = render(<LeadForm text={text} consent={consent} />);
    const startedAt = container.querySelector<HTMLInputElement>('input[name="startedAt"]');
    expect(startedAt?.value).toBe(String(Math.round(performance.timeOrigin)));
  });

  it('sends the form with both timestamps and thanks the person, moving focus there', async () => {
    submitLeadAction.mockResolvedValue({ status: 'success' });
    render(<LeadForm text={text} consent={consent} labelledBy="heading" />);
    await fillRequired();
    await userEvent.click(screen.getByRole('checkbox', { name: consent.news }));
    await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));

    const success = await screen.findByRole('heading', { name: t('leads.success.title') });
    expect(success.parentElement).toHaveFocus();
    expect(submitLeadAction).toHaveBeenCalledOnce();
    const data = sentForm();
    expect(data.get('restaurantName')).toBe('Bella Casa');
    expect(data.get('email')).toBe('mary@example.com');
    expect(data.get('newsOptIn')).toBe('on');
    expect(data.get('website')).toBe('');
    expect(Number(data.get('submittedAt'))).toBeGreaterThanOrEqual(Number(data.get('startedAt')));
  });

  it('times every send from the page, not only the first', async () => {
    submitLeadAction
      .mockResolvedValueOnce({
        status: 'invalid',
        values: {
          restaurantName: 'Bella Casa',
          contactName: '',
          email: 'mary@example.com',
          phone: '',
          city: '',
          newsOptIn: false,
        },
        fieldErrors: { contactName: 'leads.errors.required' },
      })
      .mockResolvedValueOnce({ status: 'success' });
    const { container } = render(<LeadForm text={text} consent={consent} />);
    const pageStart = String(Math.round(performance.timeOrigin));
    await userEvent.type(screen.getByLabelText(t('leads.restaurantName')), 'Bella Casa');
    await userEvent.type(screen.getByLabelText(t('leads.email')), 'mary@example.com');
    await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));

    const contact = screen.getByLabelText(t('leads.contactName'));
    await waitFor(() => {
      expect(contact).toHaveFocus();
    });
    // The result re-rendered the form; the start time is still there.
    expect(container.querySelector<HTMLInputElement>('input[name="startedAt"]')?.value).toBe(
      pageStart,
    );
    await userEvent.type(contact, 'Mary Example');
    await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));
    await screen.findByRole('heading', { name: t('leads.success.title') });

    expect(submitLeadAction).toHaveBeenCalledTimes(2);
    for (const index of [0, 1]) {
      const data = sentForm(index);
      expect(data.get('startedAt')).toBe(pageStart);
      expect(data.has('submittedAt')).toBe(true);
    }
  });

  it('moves focus to the first field that needs another look', async () => {
    submitLeadAction.mockResolvedValue({
      status: 'invalid',
      values: {
        restaurantName: 'Bella Casa',
        contactName: '',
        email: 'mary@example',
        phone: '',
        city: '',
        newsOptIn: false,
      },
      fieldErrors: { contactName: 'leads.errors.required', email: 'leads.errors.email' },
    });
    render(<LeadForm text={text} consent={consent} />);
    await userEvent.type(screen.getByLabelText(t('leads.restaurantName')), 'Bella Casa');
    await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));

    const contact = screen.getByLabelText(t('leads.contactName'));
    await waitFor(() => {
      expect(contact).toHaveFocus();
    });
    expect(contact).toHaveAccessibleDescription(t('leads.errors.required'));
    expect(screen.getByLabelText(t('leads.restaurantName'))).toHaveValue('Bella Casa');
  });

  it('does not lose the request when the browser is offline', async () => {
    online = false;
    render(<LeadForm text={text} consent={consent} />);
    await fillRequired();
    await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));

    expect(await screen.findByText(t('leads.offline.title'))).toBeInTheDocument();
    expect(submitLeadAction).not.toHaveBeenCalled();
    expect(screen.getByLabelText(t('leads.email'))).toHaveValue('mary@example.com');
  });

  it('keeps what was typed when the request fails on the way', async () => {
    submitLeadAction.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<LeadForm text={text} consent={consent} />);
    await fillRequired();
    await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));

    expect(await screen.findByRole('alert')).toHaveTextContent(t('leads.error.title'));
    expect(screen.getByLabelText(t('leads.restaurantName'))).toHaveValue('Bella Casa');
  });

  it('sends once, however many times the button is pressed', async () => {
    let finish: (state: LeadFormState) => void = () => undefined;
    submitLeadAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { container } = render(<LeadForm text={text} consent={consent} />);
    await fillRequired();
    const form = container.querySelector('form');
    await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));
    await waitFor(() => {
      expect(form).toHaveAttribute('aria-busy', 'true');
    });
    form?.requestSubmit();
    form?.requestSubmit();
    expect(submitLeadAction).toHaveBeenCalledOnce();

    finish({
      status: 'rate_limited',
      values: {
        restaurantName: '',
        contactName: '',
        email: '',
        phone: '',
        city: '',
        newsOptIn: false,
      },
    });
    expect(await screen.findByText(t('leads.rateLimited.title'))).toBeInTheDocument();
  });

  it('skips the timing check when the form was sent before its scripts started it', async () => {
    submitLeadAction.mockResolvedValue({ status: 'success' });
    const { container } = render(<LeadForm text={text} consent={consent} />);
    const startedAt = container.querySelector<HTMLInputElement>('input[name="startedAt"]');
    if (startedAt) startedAt.value = '';
    await fillRequired();
    await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));
    await screen.findByRole('heading', { name: t('leads.success.title') });
    expect(sentForm().has('submittedAt')).toBe(false);
  });
});

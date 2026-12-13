import { t } from '@tekmadev/abar-shared/copy';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LeadFormState } from '@/lib/leads/state';
import { leadFormText } from '@/lib/leads/text';

const submitLeadAction =
  vi.fn<(previous: LeadFormState, formData: FormData) => Promise<LeadFormState>>();
vi.mock('@/lib/leads/action', () => ({ submitLeadAction }));

const track = vi.fn<(event: string, properties: Record<string, unknown>) => void>();
vi.mock('@/lib/analytics/client', () => ({ track }));

const { LeadForm } = await import('./lead-form');

const consent = { invite: 'Invite wording.', news: 'News wording.' };
const text = leadFormText({ contactEmail: 'hello@example.com' });
const TERMS_NAME = 'I agree to the Terms and Privacy Notice.';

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

/** What the browser says about the person's clicks and keys (`navigator.userActivation`). */
function stubActivation(activation: { isActive: boolean; hasBeenActive: boolean }) {
  Object.defineProperty(navigator, 'userActivation', { value: activation, configurable: true });
}

let online = true;
beforeEach(() => {
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
});

afterEach(() => {
  submitLeadAction.mockReset();
  track.mockReset();
  Reflect.deleteProperty(navigator, 'userActivation');
  Reflect.deleteProperty(document, 'referrer');
});

/** The site that sent the person to the page, as the browser reports it. */
function stubReferrer(referrer: string) {
  Object.defineProperty(document, 'referrer', { value: referrer, configurable: true });
}

describe('LeadForm', () => {
  it('opens on "I\'m interested" and takes the person to the first field', async () => {
    const { container } = render(<LeadForm text={text} consent={consent} labelledBy="heading" />);
    const reveal = screen.getByText(t('leads.reveal'));
    reveal.focus();
    await userEvent.click(reveal);
    expect(container.querySelector('details')?.open).toBe(true);
    await waitFor(() => {
      expect(screen.getByLabelText(t('leads.restaurantName'))).toHaveFocus();
    });
    expect(screen.getByRole('form')).toHaveAttribute('aria-labelledby', 'heading');
  });

  it('takes the person to the first field when the browser says they just clicked', async () => {
    stubActivation({ isActive: true, hasBeenActive: true });
    render(<LeadForm text={text} consent={consent} />);
    await userEvent.click(screen.getByText(t('leads.reveal')));
    await waitFor(() => {
      expect(screen.getByLabelText(t('leads.restaurantName'))).toHaveFocus();
    });
  });

  it('leaves focus alone when the browser opened the form by itself', async () => {
    // Find-in-page, or a link to a piece of text (#:~:text=...), opens a <details> with no
    // click or key from the person.
    stubActivation({ isActive: false, hasBeenActive: false });
    const { container } = render(<LeadForm text={text} consent={consent} />);
    const details = container.querySelector('details');
    if (!details) throw new Error('No details element');
    details.open = true;
    await waitFor(() => {
      expect(details).toHaveAttribute('open');
    });
    // Give the toggle event time to arrive.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.body).toHaveFocus();
  });

  it('never takes focus from somewhere the person already went', async () => {
    const { container } = render(
      <>
        <input aria-label="Elsewhere" />
        <LeadForm text={text} consent={consent} />
      </>,
    );
    const elsewhere = screen.getByLabelText('Elsewhere');
    elsewhere.focus();
    const details = container.querySelector('details');
    if (!details) throw new Error('No details element');
    details.open = true;
    await waitFor(() => {
      expect(details).toHaveAttribute('open');
    });
    // Give the toggle event time to arrive.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(elsewhere).toHaveFocus();
  });

  it('records when the page started, so the server can tell people from bots', () => {
    const { container } = render(<LeadForm text={text} consent={consent} />);
    const startedAt = container.querySelector<HTMLInputElement>('input[name="startedAt"]');
    expect(startedAt?.value).toBe(String(Math.round(performance.timeOrigin)));
  });

  it('sends the form with both timestamps and thanks the person, moving focus there', async () => {
    submitLeadAction.mockResolvedValue({ status: 'success' });
    render(<LeadForm text={text} consent={consent} labelledBy="heading" />);
    await fillRequired();
    await userEvent.click(screen.getByRole('checkbox', { name: TERMS_NAME }));
    await userEvent.click(screen.getByRole('checkbox', { name: consent.news }));
    await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));

    const success = await screen.findByRole('heading', { name: t('leads.success.title') });
    expect(success.parentElement).toHaveFocus();
    expect(submitLeadAction).toHaveBeenCalledOnce();
    const data = sentForm();
    expect(data.get('restaurantName')).toBe('Bella Casa');
    expect(data.get('email')).toBe('mary@example.com');
    expect(data.get('acceptTerms')).toBe('on');
    expect(data.get('newsOptIn')).toBe('on');
    // Only the person's choices: which terms and notice they accepted is the server's to say.
    expect([...data.keys()].filter((key) => /version/i.test(key))).toEqual([]);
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
          acceptTerms: false,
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
        acceptTerms: false,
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

  it('moves focus to the terms box when the server says it was not ticked', async () => {
    submitLeadAction.mockResolvedValue({
      status: 'invalid',
      values: {
        restaurantName: 'Bella Casa',
        contactName: 'Mary Example',
        email: 'mary@example.com',
        phone: '',
        city: '',
        acceptTerms: false,
        newsOptIn: true,
      },
      fieldErrors: { acceptTerms: 'leads.errors.acceptTerms' },
    });
    render(<LeadForm text={text} consent={consent} />);
    await fillRequired();
    await userEvent.click(screen.getByRole('checkbox', { name: consent.news }));
    await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));

    const box = screen.getByRole('checkbox', { name: TERMS_NAME });
    await waitFor(() => {
      expect(box).toHaveFocus();
    });
    expect(sentForm().has('acceptTerms')).toBe(false);
    expect(box).toHaveAccessibleDescription(t('leads.errors.acceptTerms'));
    expect(screen.getByRole('checkbox', { name: consent.news })).toBeChecked();
    expect(screen.getByLabelText(t('leads.email'))).toHaveValue('mary@example.com');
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
        acceptTerms: false,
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

  describe('analytics', () => {
    it('counts opening, starting, sending and the result, once each, with nothing typed', async () => {
      submitLeadAction.mockResolvedValue({ status: 'success' });
      render(<LeadForm text={text} consent={consent} />);
      await userEvent.click(screen.getByText(t('leads.reveal')));
      await fillRequired();
      await userEvent.click(screen.getByRole('checkbox', { name: TERMS_NAME }));
      await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));
      await screen.findByRole('heading', { name: t('leads.success.title') });

      expect(track.mock.calls).toEqual([
        ['lead_form_opened', {}],
        ['lead_form_started', {}],
        ['lead_form_submitted', {}],
        ['lead_form_result', { outcome: 'success' }],
      ]);
      expect(JSON.stringify(track.mock.calls)).not.toMatch(/Bella|Mary|example/);
    });

    it('names the fields to fix, never what was in them', async () => {
      submitLeadAction.mockResolvedValue({
        status: 'invalid',
        values: {
          restaurantName: 'Bella Casa',
          contactName: '',
          email: 'mary@example',
          phone: '',
          city: '',
          acceptTerms: false,
          newsOptIn: false,
        },
        fieldErrors: { email: 'leads.errors.email', acceptTerms: 'leads.errors.acceptTerms' },
      });
      render(<LeadForm text={text} consent={consent} />);
      await userEvent.type(screen.getByLabelText(t('leads.restaurantName')), 'Bella Casa');
      await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));
      await waitFor(() => {
        expect(track).toHaveBeenLastCalledWith('lead_form_result', {
          outcome: 'invalid',
          fields: ['email', 'acceptTerms'],
        });
      });
      expect(JSON.stringify(track.mock.calls)).not.toMatch(/Bella|mary/);
    });

    it('counts a send while offline as offline', async () => {
      online = false;
      render(<LeadForm text={text} consent={consent} />);
      await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));
      expect(track.mock.calls).toEqual([
        ['lead_form_submitted', {}],
        ['lead_form_result', { outcome: 'offline' }],
      ]);
    });

    it('does not count the form as opened when the browser opened it', async () => {
      stubActivation({ isActive: false, hasBeenActive: false });
      const { container } = render(<LeadForm text={text} consent={consent} />);
      const details = container.querySelector('details');
      if (details) details.open = true;
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(track).not.toHaveBeenCalled();
    });
  });

  describe('where the person came from', () => {
    it('sends the host name of the site that sent them here', async () => {
      stubReferrer('https://www.google.com/');
      submitLeadAction.mockResolvedValue({ status: 'success' });
      render(<LeadForm text={text} consent={consent} />);
      await fillRequired();
      await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));
      await screen.findByRole('heading', { name: t('leads.success.title') });
      expect(sentForm().get('referrer')).toBe('www.google.com');
    });

    it('sends nothing when they came from this site or straight to the page', async () => {
      for (const referrer of [`${location.origin}/privacy`, '']) {
        stubReferrer(referrer);
        submitLeadAction.mockResolvedValue({ status: 'success' });
        const { unmount } = render(<LeadForm text={text} consent={consent} />);
        await fillRequired();
        await userEvent.click(screen.getByRole('button', { name: t('leads.submit') }));
        await screen.findByRole('heading', { name: t('leads.success.title') });
        expect(sentForm().has('referrer')).toBe(false);
        unmount();
        submitLeadAction.mockReset();
      }
    });
  });
});

import { t } from '@tekmadev/abar-shared/copy';
import { act, render, screen, waitFor } from '@testing-library/react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { prerender } from 'react-dom/static';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { LeadFormState } from '@/lib/leads/state';
import { leadFormText } from '@/lib/leads/text';

const submitLeadAction =
  vi.fn<(previous: LeadFormState, formData: FormData) => Promise<LeadFormState>>();
vi.mock('@/lib/leads/action', () => ({ submitLeadAction }));

const { LeadFormLoader } = await import('./lead-form-loader');

const consent = { invite: 'Invite wording.', news: 'News wording.' };
const text = leadFormText({ contactEmail: 'hello@example.com' });

function Page() {
  return <LeadFormLoader text={text} consent={consent} labelledBy="heading" />;
}

/** The HTML the server sends: rendered with no `window`, as on the server. */
async function serverHtml(): Promise<string> {
  vi.stubGlobal('window', undefined);
  try {
    const { prelude } = await prerender(<Page />);
    return await new Response(prelude).text();
  } finally {
    vi.unstubAllGlobals();
  }
}

/** What the browser says about the person's clicks and keys (`navigator.userActivation`). */
function stubActivation(activation: { isActive: boolean; hasBeenActive: boolean }) {
  Object.defineProperty(navigator, 'userActivation', { value: activation, configurable: true });
}

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  Reflect.deleteProperty(navigator, 'userActivation');
});

/** Puts the server's HTML in the page; `before` acts on it as a person would before scripts run. */
async function loadPage(before?: (page: HTMLElement) => void) {
  container = document.createElement('div');
  container.innerHTML = await serverHtml();
  document.body.append(container);
  before?.(container);
  const page = container;
  await act(async () => {
    root = hydrateRoot(page, <Page />);
    // The form's code, which the page loads while it starts.
    await import('./lead-form');
  });
  return page;
}

function parts(page: HTMLElement) {
  const details = page.querySelector('details');
  const startedAt = page.querySelector<HTMLInputElement>('input[name="startedAt"]');
  const restaurantName = page.querySelector<HTMLInputElement>('input[name="restaurantName"]');
  if (!details || !startedAt || !restaurantName) throw new Error('The form was not rendered');
  return { details, startedAt, restaurantName };
}

describe('LeadFormLoader', () => {
  it('renders the whole form on the server, closed behind its button', async () => {
    const html = await serverHtml();
    const page = document.createElement('div');
    page.innerHTML = html;
    const { details } = parts(page);
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')?.textContent).toBe(t('leads.reveal'));
    expect(page.querySelector('form')).not.toBeNull();
    expect(page.querySelector('input[name="acceptTerms"]')).toHaveAttribute('required');
  });

  it('puts no Suspense boundary around the form, so a result sent without JavaScript is never hidden', async () => {
    // React marks a Suspense boundary in the HTML with <!--$-->. Inside one, a form whose
    // action keeps state can be sent after the rest of the page, hidden until a script shows it
    // (lead-form-loader.tsx). The e2e test "a sent form comes back open" checks the real page.
    expect(await serverHtml()).not.toContain('<!--$');
  });

  it('takes over the server HTML in place, without moving focus', async () => {
    const page = await loadPage();
    const { details, startedAt, restaurantName } = parts(page);
    // The form's code ran: it writes the start time.
    await waitFor(() => {
      expect(startedAt.value).toBe(String(Math.round(performance.timeOrigin)));
    });
    // The same elements, now driven by React. Still closed, and focus stays where it was.
    expect(page.querySelector('input[name="restaurantName"]')).toBe(restaurantName);
    expect(details.open).toBe(false);
    expect(document.body).toHaveFocus();

    await act(async () => {
      details.querySelector('summary')?.focus();
      details.open = true;
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await waitFor(() => {
      expect(restaurantName).toHaveFocus();
    });
  });

  it('keeps what the person typed while the code was on its way', async () => {
    const page = await loadPage((html) => {
      const { details, restaurantName } = parts(html);
      details.open = true;
      restaurantName.value = 'Bella Casa';
      restaurantName.focus();
    });
    const { startedAt, restaurantName } = parts(page);
    await waitFor(() => {
      expect(startedAt.value).not.toBe('');
    });
    expect(restaurantName).toHaveValue('Bella Casa');
    // Already typing there: focus stays where it is.
    expect(restaurantName).toHaveFocus();
  });

  it('takes the person to the first field when they opened the form before the code arrived', async () => {
    // They clicked a while ago: no longer "just now", but they have acted on the page.
    stubActivation({ isActive: false, hasBeenActive: true });
    const page = await loadPage((html) => {
      const { details } = parts(html);
      details.open = true;
      details.querySelector('summary')?.focus();
    });
    const { startedAt, restaurantName, details } = parts(page);
    await waitFor(() => {
      expect(startedAt.value).not.toBe('');
    });
    expect(details.open).toBe(true);
    await waitFor(() => {
      expect(restaurantName).toHaveFocus();
    });
  });

  it('leaves focus alone when the browser opened the form before the code arrived', async () => {
    // A link to a piece of text in the form (#:~:text=...) opens it with no click or key.
    stubActivation({ isActive: false, hasBeenActive: false });
    const page = await loadPage((html) => {
      parts(html).details.open = true;
    });
    const { startedAt, details } = parts(page);
    await waitFor(() => {
      expect(startedAt.value).not.toBe('');
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(details.open).toBe(true);
    expect(document.body).toHaveFocus();
  });

  it('opens the form again, without moving focus, when the browser restored what was typed', async () => {
    // Back to the page without the back-forward cache (or a reload): the browser puts the
    // values back, but the form comes back closed, so they look lost.
    stubActivation({ isActive: false, hasBeenActive: false });
    const page = await loadPage((html) => {
      const { details, restaurantName } = parts(html);
      expect(details.open).toBe(false);
      restaurantName.value = 'Bella Casa';
      const news = html.querySelector<HTMLInputElement>('input[name="newsOptIn"]');
      if (news) news.checked = true;
    });
    const { startedAt, details, restaurantName } = parts(page);
    await waitFor(() => {
      expect(startedAt.value).not.toBe('');
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(details.open).toBe(true);
    expect(restaurantName).toHaveValue('Bella Casa');
    expect(page.querySelector('input[name="newsOptIn"]')).toBeChecked();
    expect(document.body).toHaveFocus();
  });

  it('stays closed when nothing was restored', async () => {
    stubActivation({ isActive: false, hasBeenActive: false });
    const page = await loadPage();
    const { startedAt, details } = parts(page);
    await waitFor(() => {
      expect(startedAt.value).not.toBe('');
    });
    // The start time is hidden and set by the code itself: it never counts as restored.
    expect(details.open).toBe(false);
  });

  it('shows the form when rendered in the browser alone', async () => {
    await act(async () => {
      render(<Page />);
      await Promise.resolve();
    });
    expect(await screen.findByText(t('leads.reveal'))).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'I agree to the Terms and Privacy Notice.' }),
    ).toBeRequired();
  });
});

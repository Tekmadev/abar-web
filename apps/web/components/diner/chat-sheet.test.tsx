import type { ChatAnswer } from '@tekmadev/abar-shared/chat';
import { t, tPlural } from '@tekmadev/abar-shared/copy';
import type { PublishedMenu } from '@tekmadev/abar-shared/schemas';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { getCart, resetCartCache } from '@/lib/restaurants/cart';
import { seedMenu, seedProfile } from '@/test/restaurant-fixture';

import { RestaurantView } from './restaurant-view';

vi.mock('@/lib/env/public', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co' },
}));
const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const NOW = '2026-12-15T17:30:00.000Z';
const SESSION = '0b0e7c52-5d0a-4a53-9d6e-5f1f3c1d2a01';
const menu = seedMenu('bella-casa');

function idOf(name: string, from: PublishedMenu = menu): string {
  for (const { sections } of from.menus) {
    for (const { items } of sections) {
      const item = items.find((candidate) => candidate.name === name);
      if (item !== undefined) return item.id;
    }
  }
  throw new Error(`No dish named ${name}`);
}

const plain: ChatAnswer = {
  outcome: 'answered',
  needs: [],
  dishes: [],
  more: 0,
  text: null,
  confirm: false,
  wholeMenuHalal: false,
  halalCertifiedBy: null,
};

const start = (fields: Record<string, unknown> = {}) => ({
  type: 'start',
  session_id: SESSION,
  questions_left: 19,
  preferences: [],
  ...fields,
});
const finished = (answer: Partial<ChatAnswer>) => ({ type: 'answer', ...plain, ...answer });

const fetchMock = vi.fn<typeof fetch>();

/** The next question's answer: these events, or a stream that the test writes to. */
function answers(...events: unknown[]) {
  fetchMock.mockResolvedValueOnce(
    new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')),
  );
}

function answersSlowly() {
  let stream: ReadableStreamDefaultController<Uint8Array> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      stream = controller;
    },
  });
  fetchMock.mockResolvedValueOnce(new Response(body));
  return (event: unknown) =>
    stream?.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
}

function lastSent(): unknown {
  return JSON.parse(fetchMock.mock.lastCall?.[1]?.body as string);
}

async function openChat() {
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <RestaurantView
        profile={seedProfile('bella-casa')}
        menu={menu}
        renderedAt={NOW}
        table={null}
        canAsk
      />
    </ToastProvider>,
  );
  await user.click(screen.getByRole('button', { name: t('chat.title') }));
  const chat = within(await screen.findByRole('dialog', { name: t('chat.title') }));
  return {
    user,
    chat,
    /** Waits for an answer, as a screen reader hears it. */
    hear: async (text: string) => {
      await waitFor(() => {
        expect(chat.getByRole('status')).toHaveTextContent(text);
      });
    },
    ask: async (question: string) => {
      await user.type(chat.getByRole('textbox', { name: t('chat.title') }), question);
      await user.click(chat.getByRole('button', { name: t('chat.send') }));
    },
  };
}

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
});
beforeEach(() => {
  window.localStorage.clear();
  resetCartCache();
  track.mockClear();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the menu chat', () => {
  it('is not there unless it is on', () => {
    render(
      <ToastProvider>
        <RestaurantView
          profile={seedProfile('bella-casa')}
          menu={menu}
          renderedAt={NOW}
          table={null}
        />
      </ToastProvider>,
    );
    expect(screen.queryByRole('button', { name: t('chat.title') })).not.toBeInTheDocument();
  });

  it('shows words as they come in, then the answer with its dishes', async () => {
    const { user, chat } = await openChat();
    const write = answersSlowly();
    await user.click(chat.getByRole('button', { name: t('chat.prompts.popular') }));
    expect(chat.getByText(t('chat.prompts.popular'))).toBeVisible();
    expect(chat.getAllByText(t('chat.thinking'))).not.toHaveLength(0);
    expect(fetchMock.mock.lastCall?.[0]).toBe('/r/bella-casa/ask');
    expect(lastSent()).toEqual({ sessionId: null, message: t('chat.prompts.popular') });

    write(start());
    write({ type: 'text', text: 'Guests love the Margherita.' });
    expect(await chat.findByText('Guests love the Margherita.')).toBeVisible();
    write(
      finished({
        text: 'Guests love the Margherita. It is baked to order.',
        dishes: [{ id: idOf('Margherita'), verdict: null }],
        confirm: true,
      }),
    );
    expect(await chat.findByRole('button', { name: /^Margherita, / })).toBeVisible();
    expect(chat.queryByText('Guests love the Margherita.')).not.toBeInTheDocument();
    expect(chat.getByText(t('safety.allergenDisclaimer'))).toBeVisible();
    expect(chat.getByRole('status')).toHaveTextContent(/baked to order\. Margherita/);
    expect(track).toHaveBeenCalledWith('menu_chat_asked', {
      restaurant: 'bella-casa',
      from: 'suggestion',
      number: 1,
    });
    expect(track).toHaveBeenCalledWith('menu_chat_answered', {
      restaurant: 'bella-casa',
      outcome: 'answered',
      dishes: 1,
    });
  });

  it('adds a dish from an answer to the order', async () => {
    const { user, chat, ask } = await openChat();
    answers(start(), finished({ dishes: [{ id: idOf('Lasagna al forno'), verdict: null }] }));
    await ask('Do you have lasagna?');
    await user.click(
      await chat.findByRole('button', {
        name: t('quantity.addItem', { item: 'Lasagna al forno' }),
      }),
    );
    expect(getCart()?.lines).toMatchObject([{ itemId: idOf('Lasagna al forno'), quantity: 1 }]);
  });

  it('sorts dishes by what the restaurant confirmed, and offers "+" only for those that fit', async () => {
    const { chat, ask } = await openChat();
    answers(
      start(),
      finished({
        needs: ['gluten_free'],
        dishes: [
          { id: idOf('Burrata'), verdict: 'fits' },
          { id: idOf('Margherita'), verdict: 'conflicts' },
          { id: idOf('Funghi'), verdict: 'ask' },
        ],
        more: 2,
        confirm: true,
      }),
    );
    await ask('What is gluten free?');
    const heading = await chat.findByRole('heading', { name: t('chat.verdicts.fits') });
    expect(chat.getByText(t('chat.forNeeds', { needs: 'gluten-free' }))).toBeVisible();
    const groupOf = (name: string) => {
      const section = chat.getByRole('heading', { name }).closest('section');
      if (section === null) throw new Error(`No group ${name}`);
      return within(section);
    };
    expect(heading).toBeVisible();
    const add = /^Add /;
    expect(groupOf(t('chat.verdicts.fits')).getByRole('button', { name: add })).toBeVisible();
    for (const [title, dish] of [
      [t('chat.verdicts.conflicts'), /^Margherita, /],
      [t('chat.verdicts.ask'), /^Funghi, /],
    ] as const) {
      expect(groupOf(title).getByRole('button', { name: dish })).toBeVisible();
      expect(groupOf(title).queryByRole('button', { name: add })).not.toBeInTheDocument();
    }
    expect(chat.getByText(tPlural('chat.more', 2))).toBeVisible();
  });

  it('has something to show the server: the question, the needs and the dishes', async () => {
    const { user, chat, ask } = await openChat();
    answers(
      start({ preferences: ['peanut'] }),
      finished({
        needs: ['tree_nut'],
        dishes: [{ id: idOf('Cannoli'), verdict: 'conflicts' }],
        confirm: true,
      }),
    );
    await ask('I have a nut allergy');
    expect(await chat.findByText(t('chat.preferences'))).toHaveTextContent('No peanuts');
    await user.click(chat.getByRole('button', { name: t('safety.confirmWithServer') }));
    const shown = within(screen.getByRole('dialog', { name: t('chat.forServer.title') }));
    for (const text of ['I have a nut allergy', 'No tree nuts', 'Cannoli']) {
      expect(shown.getByText(text)).toBeVisible();
    }
    await user.click(shown.getByRole('button', { name: t('chat.forServer.back') }));
    expect(screen.getByRole('dialog', { name: t('chat.title') })).toBeVisible();
  });

  it('keeps the conversation going, and says when it is full', async () => {
    const { user, chat, ask, hear } = await openChat();
    answers(start(), finished({ text: 'One.' }));
    await ask('First?');
    await hear('One.');
    answers(start({ questions_left: 0 }), finished({ text: 'Two.' }));
    await ask('Second?');
    await hear('Two.');
    expect(lastSent()).toEqual({ sessionId: SESSION, message: 'Second?' });
    expect(chat.getByText('One.')).toBeInTheDocument();

    expect(chat.getByText(t('chat.full'))).toBeVisible();
    expect(chat.queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(chat.getByRole('button', { name: t('chat.startNew') }));
    expect(chat.queryByText('Two.')).not.toBeInTheDocument();
    answers(start(), finished({ text: 'Three.' }));
    await ask('Third?');
    expect(lastSent()).toEqual({ sessionId: null, message: 'Third?' });
  });

  it('drops what was said before when another conversation has begun', async () => {
    const { chat, ask, hear } = await openChat();
    answers(start(), finished({ text: 'One.' }));
    await ask('No peanuts please');
    await hear('One.');
    answers(
      start({ session_id: '0b0e7c52-5d0a-4a53-9d6e-5f1f3c1d2a02' }),
      finished({ text: 'Two.' }),
    );
    await ask('What is good?');
    await hear('Two.');
    expect(chat.queryByText('No peanuts please')).not.toBeInTheDocument();
  });

  it('can be asked again when there was no answer', async () => {
    const { user, chat, ask, hear } = await openChat();
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await ask('What is good?');
    // A connection that ends before the answer counts as no answer too.
    answers(start(), { type: 'text', text: 'Half an' });
    await user.click(await chat.findByRole('button', { name: t('common.retry') }));
    answers(start(), finished({ text: 'One.' }));
    await user.click(await chat.findByRole('button', { name: t('common.retry') }));
    await hear('One.');
    expect(chat.getAllByText('What is good?')).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('says why there are no more answers for now', async () => {
    const { chat, ask } = await openChat();
    fetchMock.mockResolvedValueOnce(Response.json({ error: 'daily_limit' }, { status: 429 }));
    await ask('What is good?');
    await waitFor(() => {
      expect(chat.getAllByText(t('chat.limitReached'))).not.toHaveLength(0);
    });
    expect(chat.queryByRole('button', { name: t('common.retry') })).not.toBeInTheDocument();
    expect(chat.getByRole('button', { name: t('chat.talkToStaff') })).toBeVisible();
  });

  it('asks the server when a dish of the answer is not on this page', async () => {
    const { chat, ask } = await openChat();
    answers(start(), finished({ dishes: [{ id: 'gone', verdict: 'fits' }], confirm: true }));
    await ask('Anything vegan?');
    await waitFor(() => {
      expect(chat.getAllByText(t('chat.askServer'))).not.toHaveLength(0);
    });
  });
});

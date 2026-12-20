import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CRUST,
  DIAVOLA,
  DRAFT_ID,
  DRINKS_ID,
  ESPRESSO_DISH,
  fakeDraftDish,
  fakeDraftMenu,
  fakeReadyMenu,
  fakeTag,
  LIVE_ID,
  LUNCH,
  PIZZE_ID,
  TOPPINGS,
} from '@/test/menu-editor-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';

import { MenuEditor, type MenuEditorProps } from './menu-editor';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
// As Next.js does it: the page's address is followed, however it changes.
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (changed) => {
          window.addEventListener('popstate', changed);
          return () => {
            window.removeEventListener('popstate', changed);
          };
        },
        () => window.location.search,
      ),
    ),
}));
const actions = vi.hoisted(() => ({
  deleteChoiceAction: vi.fn(),
  deleteDishAction: vi.fn(),
  deleteSectionAction: vi.fn(),
  markDishesReviewedAction: vi.fn(),
  publishMenuAction: vi.fn(),
  renameMenuAction: vi.fn(),
  saveChoiceAction: vi.fn(),
  saveDishAction: vi.fn(),
  saveSectionAction: vi.fn(),
  saveServingWindowAction: vi.fn(),
  setDishAvailabilityAction: vi.fn(),
  sortMenuAction: vi.fn(),
  uploadDishPhotoAction: vi.fn(),
}));
vi.mock('@/lib/dashboard/menu-actions', () => actions);

const MARGHERITA = fakeDraftDish();
const READY = fakeReadyMenu();

beforeEach(() => {
  const tell = () => {
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
  };
  for (const way of ['pushState', 'replaceState'] as const) {
    const real = window.history[way].bind(window.history);
    vi.spyOn(window.history, way).mockImplementation((...args) => {
      real(...args);
      tell();
    });
  }
  vi.stubGlobal('scrollTo', vi.fn());
  for (const action of Object.values(actions)) action.mockResolvedValue({ ok: true });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const editor = (props: Partial<MenuEditorProps> = {}) => (
  <MenuEditor
    restaurant={fakeManagedRestaurant()}
    draft={fakeDraftMenu()}
    windows={[LUNCH]}
    currency="CAD"
    timeZone="America/Toronto"
    publishedAt="2026-12-11T17:00:00Z"
    importNotes={[]}
    renderedAt="2026-12-19T20:00:00Z"
    links={{ list: '/dashboard/menu', query: '' }}
    {...props}
  />
);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const box = (name: string | RegExp) => screen.getByRole('textbox', { name });
const row = (name: RegExp) => screen.getByRole('button', { name });
const title = (name: string) => screen.findByRole('heading', { level: 1, name });
const dialog = () => screen.findByRole('dialog');
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
const saveDish = () => button(tStaff('menuPage.dish.save'));

describe('the menu', () => {
  it('lists the dishes as guests read them, with what only its owner sees', () => {
    render(editor());
    expect(screen.getByRole('heading', { level: 1, name: 'Dinner' })).toBeInTheDocument();
    expect(screen.getByText(/Guests see the menu from December 11/)).toBeInTheDocument();
    const pizze = screen.getByRole('region', { name: 'Pizze' });
    expect(within(pizze).getByText('Lunch, 11:30 a.m. to 3 p.m.')).toBeInTheDocument();
    expect(row(/^Margherita/)).toHaveTextContent('$18.50');
    const diavola = row(/^Diavola/);
    expect(diavola).toHaveTextContent(tStaff('menuPage.editor.status.noPrice'));
    expect(diavola).toHaveTextContent(tStaff('menuPage.editor.status.review'));
    // Nobody confirmed what the AI read, so it is not shown as if somebody had.
    expect(diavola).not.toHaveTextContent('Contains gluten');
    expect(row(/^Espresso/)).toHaveTextContent(tStaff('menuPage.editor.noAllergens'));
    expect(screen.getByRole('link', { name: tStaff('menuPage.editor.preview') })).toHaveAttribute(
      'href',
      `/dashboard/menu/${DRAFT_ID}/preview`,
    );
  });

  it('says when guests never saw it, and starts with a section', async () => {
    const user = userEvent.setup();
    render(editor({ draft: fakeDraftMenu({ live_menu_id: null, sections: [] }) }));
    expect(screen.getByText(tStaff('menuPage.editor.neverPublished'))).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: tStaff('menuPage.editor.publish') }),
    ).not.toBeInTheDocument();
    await user.click(button(tStaff('menuPage.editor.addSection')));
    await user.type(within(await dialog()).getByRole('textbox', { name: 'Name' }), 'Starters');
    await user.click(button(tStaff('menuPage.save')));
    await closed();
    expect(actions.saveSectionAction).toHaveBeenCalledWith(
      DRAFT_ID,
      expect.objectContaining({ name: 'Starters', availability_id: null }),
    );
    expect(screen.getByText('Starters is saved.')).toBeInTheDocument();
  });

  it('finds dishes, and shows only those to check', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(button(tStaff('menuPage.editor.filter.toCheck', { count: 1 })));
    expect(screen.getByRole('heading', { name: 'Diavola' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Margherita' })).not.toBeInTheDocument();
    await user.click(button(tStaff('menuPage.editor.filter.all')));
    const search = screen.getByRole('searchbox');
    await user.type(search, 'espr');
    expect(row(/^Espresso/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Pizze' })).not.toBeInTheDocument();
    await user.type(search, 'x');
    expect(screen.getByText('No dish matches "esprx".')).toBeInTheDocument();
  });

  it('says what the kitchen took off today', () => {
    const soldOut = fakeDraftDish({ sold_out_until: '2026-12-20T10:00:00Z' });
    const off = { ...ESPRESSO_DISH, is_available: false };
    const [pizze, drinks] = fakeDraftMenu().sections;
    if (pizze === undefined || drinks === undefined) throw new Error('The fixture has two.');
    const draft = fakeDraftMenu({
      sections: [
        { ...pizze, items: [soldOut] },
        { ...drinks, items: [off] },
      ],
    });
    render(editor({ draft }));
    expect(row(/^Margherita/)).toHaveTextContent(tStaff('menuPage.editor.status.soldOut'));
    expect(row(/^Espresso/)).toHaveTextContent(tStaff('menuPage.editor.status.off'));
  });

  it('can be renamed, and says when the name is taken', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(button(tStaff('menuPage.editor.rename')));
    const name = within(await dialog()).getByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.click(button(tStaff('menuPage.save')));
    expect(name).toBeInvalid();
    expect(screen.getByText(tStaff('menuPage.errors.name'))).toBeInTheDocument();
    expect(actions.renameMenuAction).not.toHaveBeenCalled();
    actions.renameMenuAction.mockResolvedValueOnce({ ok: false, error: 'name_taken' });
    await user.type(name, 'Lunch');
    await user.click(button(tStaff('menuPage.save')));
    expect(await screen.findByText(tStaff('menuPage.errors.nameTaken'))).toBeInTheDocument();
    await user.click(button(tStaff('menuPage.save')));
    await closed();
    expect(screen.getByText('The menu is called Lunch now.')).toBeInTheDocument();
  });

  it('changes its order with arrows, and saves every section with its dishes', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(button(tStaff('menuPage.editor.order.change')));
    expect(button('Move Pizze up')).toBeDisabled();
    expect(button('Move Margherita up')).toBeDisabled();
    await user.click(button('Move Diavola down'));
    expect(screen.getByRole('status')).toHaveTextContent(
      tStaff('menuPage.editor.order.movedTo', {
        name: 'Diavola',
        section: 'Drinks',
        place: 1,
        count: 2,
      }),
    );
    await user.click(button('Move Drinks up'));
    await user.click(button(tStaff('menuPage.editor.order.save')));
    expect(await screen.findByText(tStaff('menuPage.editor.ordered'))).toBeInTheDocument();
    expect(actions.sortMenuAction).toHaveBeenCalledWith(DRAFT_ID, [
      { section_id: DRINKS_ID, item_ids: [DIAVOLA.id, ESPRESSO_DISH.id] },
      { section_id: PIZZE_ID, item_ids: [MARGHERITA.id] },
    ]);
  });

  it('keeps the order that was not saved, and says why', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(button(tStaff('menuPage.editor.order.change')));
    await user.click(button('Move Drinks up'));
    actions.sortMenuAction.mockRejectedValue(new Error('offline'));
    await user.click(button(tStaff('menuPage.editor.order.save')));
    expect(await screen.findByText(tStaff('menuPage.errors.failed'))).toBeInTheDocument();
    expect(button('Move Drinks up')).toBeDisabled();
    await user.click(button(tStaff('menuPage.cancel')));
    expect(await title('Dinner')).toBeInTheDocument();
  });
});

describe('a section', () => {
  it('is served at a time of its own, made with it', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(button('Edit the section Drinks'));
    const form = within(await dialog());
    await user.selectOptions(form.getByRole('combobox'), tStaff('menuPage.section.newTime'));
    await user.click(form.getByRole('button', { name: tStaff('menuPage.save') }));
    expect(form.getByText(tStaff('menuPage.errors.times'))).toBeInTheDocument();
    const name = form.getByRole('textbox', { name: tStaff('menuPage.section.timeName') });
    expect(name).toHaveFocus();
    await user.type(name, 'Happy hour');
    fireEvent.change(form.getByLabelText('From'), { target: { value: '22:00' } });
    fireEvent.change(form.getByLabelText('To'), { target: { value: '01:00' } });
    expect(form.getByText(tStaff('menuPage.section.nextDay'))).toBeInTheDocument();
    // Sunday off.
    await user.click(form.getByRole('button', { name: 'Sun' }));
    await user.click(form.getByRole('button', { name: tStaff('menuPage.save') }));
    await closed();
    const [, window] = actions.saveServingWindowAction.mock.calls[0] as [string, { id: string }];
    expect(window).toMatchObject({
      name: 'Happy hour',
      days: [1, 2, 3, 4, 5, 6],
      start_time: '22:00',
      end_time: '01:00',
    });
    expect(actions.saveSectionAction).toHaveBeenCalledWith(DRAFT_ID, {
      id: DRINKS_ID,
      name: 'Drinks',
      description: '',
      availability_id: window.id,
    });
  });

  it('changes a time other sections use too, and says so', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(button('Edit the section Pizze'));
    const form = within(await dialog());
    await user.click(form.getByRole('button', { name: tStaff('menuPage.section.changeTime') }));
    expect(form.getByText(tStaff('menuPage.section.timeNow'))).toBeInTheDocument();
    expect(form.getByLabelText('From')).toHaveValue('11:30');
    actions.saveServingWindowAction.mockResolvedValueOnce({ ok: false, error: 'signed_out' });
    await user.click(form.getByRole('button', { name: tStaff('menuPage.save') }));
    expect(await form.findByText(tStaff('menuPage.errors.signed_out'))).toBeInTheDocument();
    expect(actions.saveSectionAction).not.toHaveBeenCalled();
  });

  it('is deleted with its dishes, after a question', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(button('Edit the section Pizze'));
    await user.click(
      within(await dialog()).getByRole('button', { name: tStaff('menuPage.section.delete') }),
    );
    const question = within(await screen.findByRole('dialog', { name: 'Delete Pizze?' }));
    expect(question.getByText(tStaffPlural('menuPage.confirm.sectionBody', 2))).toBeInTheDocument();
    await user.click(question.getByRole('button', { name: tStaff('menuPage.confirm.delete') }));
    await closed();
    expect(actions.deleteSectionAction).toHaveBeenCalledWith(PIZZE_ID);
    expect(screen.getByText('Pizze is deleted.')).toBeInTheDocument();
  });
});

describe('a dish', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>, name: RegExp, props = {}) => {
    const view = render(editor(props));
    await user.click(row(name));
    return view;
  };

  it('opens on a page of its own and saves everything on its form', async () => {
    const user = userEvent.setup();
    await open(user, /^Margherita/);
    expect(await title('Margherita')).toHaveFocus();
    expect(window.location.search).toContain(`dish=${MARGHERITA.id}`);
    await user.clear(box('Name'));
    await user.type(box('Name'), 'Margherita DOP');
    await user.clear(box('Price'));
    await user.type(box('Price'), '21.50');
    await user.click(
      within(screen.getByRole('group', { name: 'May contain' })).getByRole('button', {
        name: 'Soy',
      }),
    );
    await user.click(button(tStaff('menuPage.dish.allergens.more')));
    await user.click(
      within(screen.getByRole('group', { name: 'Made without' })).getByRole('button', {
        name: 'Egg',
      }),
    );
    await user.click(
      within(screen.getByRole('group', { name: 'Good for' })).getByRole('button', {
        name: 'Vegetarian',
      }),
    );
    await user.click(button("Chef's pick"));
    await user.click(button('Mild'));
    await user.type(box(/^Portion/), 'Serves two');
    await user.type(box(/^Calories/), '9a00');
    await user.type(box(/^Goes well with/), 'Chianti');
    await user.type(box(/^Notes/), 'Raw egg{Enter}Very hot');
    // Guests will read it like this.
    const guests = screen.getByRole('region', { name: tStaff('menuPage.dish.guests.title') });
    expect(guests).toHaveTextContent('Margherita DOP');
    expect(guests).toHaveTextContent('$21.50');
    await user.click(saveDish());
    await waitFor(() => {
      const [draft, saved, photo] = actions.saveDishAction.mock.lastCall as unknown[];
      // Nobody touched the photo, so nothing is said about it.
      expect([draft, photo]).toEqual([DRAFT_ID, undefined]);
      expect(saved).toEqual({
        id: MARGHERITA.id,
        section_id: PIZZE_ID,
        name: 'Margherita DOP',
        description: MARGHERITA.description,
        base_price_cents: 2150,
        badges: ['popular', 'chef_pick', 'spicy_level_1'],
        extras: {
          portion: 'Serves two',
          pairing: 'Chianti',
          calories: 900,
          notes: ['Raw egg', 'Very hot'],
        },
        variants: [],
        choice_ids: [CRUST.id],
        tags: [
          { code: 'gluten', status: 'contains', confirmed: true },
          { code: 'soy', status: 'may_contain', confirmed: true },
          { code: 'egg', status: 'free_of', confirmed: true },
          { code: 'spicy', status: 'contains', confirmed: true },
        ],
      });
    });
    // Back on the menu, at the dish.
    expect(await screen.findByText('Margherita DOP is saved.')).toBeInTheDocument();
    await waitFor(() => {
      expect(row(/^Margherita/)).toHaveFocus();
    });
    expect(track).toHaveBeenCalledWith('menu_dish_saved', {
      restaurant: 'bella-casa',
      added: false,
      photo: false,
    });
  });

  it('is added to a section, one after the other', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(button('Add a dish to Drinks'));
    expect(await title(tStaff('menuPage.dish.newTitle'))).toBeInTheDocument();
    expect(box('Name')).toHaveFocus();
    // Nothing to say about what is on the menu today: guests do not have it yet.
    expect(screen.queryByText(tStaff('menuPage.dish.now.title'))).not.toBeInTheDocument();
    await user.click(saveDish());
    expect(box('Name')).toHaveAccessibleDescription(tStaff('menuPage.errors.name'));
    expect(actions.saveDishAction).not.toHaveBeenCalled();
    await user.type(box('Name'), 'Macchiato');
    await user.click(button(tStaff('menuPage.dish.saveAndNew')));
    expect(await screen.findByText('Macchiato is saved.')).toBeInTheDocument();
    expect(box('Name')).toHaveValue('');
    await user.type(box('Name'), 'Ristretto');
    await user.click(saveDish());
    expect(await title('Dinner')).toBeInTheDocument();
    const saved = actions.saveDishAction.mock.calls.map(([, dish]) => dish as { id: string });
    expect(saved).toMatchObject([
      { name: 'Macchiato', section_id: DRINKS_ID, base_price_cents: null },
      { name: 'Ristretto', section_id: DRINKS_ID },
    ]);
    expect(saved[0]?.id).not.toBe(saved[1]?.id);
  });

  it('loses nothing typed while it is being saved, or before the next page is there', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(button('Add a dish to Drinks'));
    await user.type(box('Name'), 'Macchiato');
    let answer: (result: { ok: true }) => void = () => undefined;
    actions.saveDishAction.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    // The address is followed a moment later, as Next.js does it.
    const tell = vi.fn();
    const real = History.prototype.replaceState.bind(window.history);
    vi.spyOn(window.history, 'replaceState').mockImplementationOnce((...args) => {
      real(...args);
      tell();
    });
    await user.click(button(tStaff('menuPage.dish.saveAndNew')));
    await user.type(box('Name'), ' freddo');
    answer({ ok: true });
    await waitFor(() => {
      expect(tell).toHaveBeenCalledOnce();
    });
    expect(box('Name')).toHaveValue('');
    await user.type(box('Name'), 'Ristretto');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(box('Name')).toHaveValue('Ristretto');
    await user.click(saveDish());
    await waitFor(() => {
      expect(actions.saveDishAction).toHaveBeenCalledTimes(2);
    });
    const saved = actions.saveDishAction.mock.calls.map(([, dish]) => dish as { id: string });
    expect(saved).toMatchObject([{ name: 'Macchiato' }, { name: 'Ristretto' }]);
    expect(saved[0]?.id).not.toBe(saved[1]?.id);
    // The end of the first name came too late, and is still there to save.
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
  });

  it('keeps what was typed when saving fails', async () => {
    const user = userEvent.setup();
    await open(user, /^Margherita/);
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), ' 2');
    for (const [error, text] of [
      ['unavailable', tStaff('menuPage.errors.failed')],
      ['signed_out', tStaff('menuPage.errors.signed_out')],
      ['no_draft', tStaff('menuPage.errors.no_draft')],
    ] as const) {
      actions.saveDishAction.mockResolvedValueOnce({ ok: false, error });
      await user.click(saveDish());
      expect(await screen.findByText(text)).toBeInTheDocument();
    }
    expect(box('Name')).toHaveValue('Margherita 2');
  });

  it('asks before typing is lost, and shows in the menu what is not saved', async () => {
    const user = userEvent.setup();
    await open(user, /^Margherita/);
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), ' 2');
    await user.click(button('Back to Dinner'));
    const question = within(
      await screen.findByRole('dialog', { name: tStaff('menuPage.confirm.leaveTitle') }),
    );
    await user.click(question.getByRole('button', { name: tStaff('menuPage.confirm.stay') }));
    await closed();
    expect(box('Name')).toHaveValue('Margherita 2');
    // The browser's own Back leaves at once and loses nothing.
    act(() => {
      window.history.back();
    });
    expect(await title('Dinner')).toBeInTheDocument();
    expect(row(/^Margherita/)).toHaveTextContent(tStaff('menuPage.editor.status.unsaved'));
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    await user.click(row(/^Margherita/));
    expect(await screen.findByRole('textbox', { name: 'Name' })).toHaveValue('Margherita 2');
    await user.click(button(tStaff('menuPage.dish.cancel')));
    await user.click(
      within(await dialog()).getByRole('button', { name: tStaff('menuPage.confirm.leave') }),
    );
    expect(await title('Dinner')).toBeInTheDocument();
    expect(row(/^Margherita/)).not.toHaveTextContent(tStaff('menuPage.editor.status.unsaved'));
  });

  it('comes in sizes, each with a name and a price', async () => {
    const user = userEvent.setup();
    await open(user, /^Margherita/);
    await user.click(screen.getByRole('checkbox', { name: tStaff('menuPage.dish.hasSizes') }));
    await user.click(saveDish());
    const sizes = within(screen.getByRole('group', { name: 'Sizes' }));
    expect(sizes.getByText(tStaff('menuPage.errors.sizesCount'))).toBeInTheDocument();
    await waitFor(() => {
      expect(sizes.getByRole('textbox', { name: 'Size 1' })).toHaveFocus();
    });
    await user.type(sizes.getByRole('textbox', { name: 'Size 1' }), 'Small');
    await user.click(saveDish());
    expect(sizes.getByText(tStaff('menuPage.errors.sizes'))).toBeInTheDocument();
    await waitFor(() => {
      expect(sizes.getByRole('textbox', { name: 'Price of size 1' })).toHaveFocus();
    });
    await user.type(sizes.getByRole('textbox', { name: 'Price of size 1' }), '14');
    await user.type(sizes.getByRole('textbox', { name: 'Size 2' }), 'Large');
    await user.type(sizes.getByRole('textbox', { name: 'Price of size 2' }), '19');
    await user.click(sizes.getByRole('button', { name: tStaff('menuPage.dish.sizes.add') }));
    await user.click(sizes.getByRole('button', { name: 'Remove size 3' }));
    await user.selectOptions(sizes.getByRole('combobox'), 'Large');
    await user.click(saveDish());
    await waitFor(() => {
      expect(actions.saveDishAction).toHaveBeenCalledOnce();
    });
    expect(actions.saveDishAction.mock.calls[0]?.[1]).toMatchObject({
      base_price_cents: null,
      variants: [
        { name: 'Small', price_cents: 1400, is_default: false },
        { name: 'Large', price_cents: 1900, is_default: true },
      ],
    });
  });

  it('shows "Ask staff" to guests until its owner agrees with what the AI read', async () => {
    const user = userEvent.setup();
    await open(user, /^Diavola/);
    const guests = screen.getByRole('region', { name: tStaff('menuPage.dish.guests.title') });
    expect(guests).toHaveTextContent('Ask staff');
    const agree = screen.getByRole('checkbox', {
      name: tStaff('menuPage.dish.allergens.agree'),
    });
    await user.click(agree);
    expect(guests).toHaveTextContent('Contains gluten');
    await user.click(agree);
    expect(guests).toHaveTextContent('Ask staff');
    await user.click(saveDish());
    await waitFor(() => {
      expect(actions.saveDishAction).toHaveBeenCalledOnce();
    });
    expect(actions.saveDishAction.mock.calls[0]?.[1]).toMatchObject({
      tags: [{ code: 'gluten', confirmed: false }, { code: 'spicy' }],
    });
  });

  it('is never called good for a diet it cannot be good for', async () => {
    const user = userEvent.setup();
    await open(user, /^Margherita/);
    await user.click(
      within(screen.getByRole('group', { name: 'Good for' })).getByRole('button', {
        name: 'Gluten-free',
      }),
    );
    expect(screen.getByText("Gluten-free doesn't go with gluten. Check both.")).toBeInTheDocument();
    await user.click(saveDish());
    expect(actions.saveDishAction).not.toHaveBeenCalled();
  });

  it('is sold out today at once, without publishing', async () => {
    const user = userEvent.setup();
    await open(user, /^Margherita/);
    const now = screen.getByRole('combobox', { name: tStaff('menuPage.dish.now.title') });
    expect(now).toHaveValue('available');
    actions.setDishAvailabilityAction.mockResolvedValueOnce({ ok: false, error: 'unavailable' });
    await user.selectOptions(now, 'Sold out today');
    expect(actions.setDishAvailabilityAction).toHaveBeenCalledWith(MARGHERITA.id, 'sold_out_today');
    expect(await screen.findByText(tStaff('menuPage.errors.failed'))).toBeInTheDocument();
    expect(now).toHaveValue('available');
  });

  it('is deleted after a question that says what guests will notice', async () => {
    const user = userEvent.setup();
    await open(user, /^Margherita/);
    await user.click(button(tStaff('menuPage.dish.delete')));
    const question = within(await screen.findByRole('dialog', { name: 'Delete Margherita?' }));
    expect(question.getByText(tStaff('menuPage.confirm.dishBody'))).toBeInTheDocument();
    await user.click(question.getByRole('button', { name: tStaff('menuPage.confirm.delete') }));
    expect(await screen.findByText('Margherita is deleted.')).toBeInTheDocument();
    expect(actions.deleteDishAction).toHaveBeenCalledWith(MARGHERITA.id);
  });
});

describe('a choice on a dish', () => {
  it('is made from the dish without saving the dish', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(row(/^Margherita/));
    await user.click(button(tStaff('menuPage.dish.choices.add')));
    const form = within(await dialog());
    const save = form.getByRole('button', { name: tStaff('menuPage.save') });
    await user.click(save);
    const name = form.getByRole('textbox', { name: tStaff('menuPage.choice.name') });
    expect(name).toHaveFocus();
    await user.type(name, 'Dip');
    await user.click(save);
    expect(form.getByText(tStaff('menuPage.errors.optionsCount'))).toBeInTheDocument();
    await user.type(form.getByRole('textbox', { name: 'Option 1' }), 'Aioli');
    await user.type(form.getByRole('textbox', { name: 'Extra price of option 1' }), '1.50');
    await user.click(form.getByRole('button', { name: tStaff('menuPage.choice.addOption') }));
    await user.click(form.getByRole('button', { name: 'Remove option 3' }));
    await user.click(form.getByRole('radio', { name: 'Set it yourself' }));
    await user.type(form.getByRole('textbox', { name: 'At least' }), '2');
    await user.click(save);
    expect(form.getByText(tStaff('menuPage.errors.range'))).toBeInTheDocument();
    await user.clear(form.getByRole('textbox', { name: 'At least' }));
    await user.type(form.getByRole('textbox', { name: 'At most' }), '1');
    await user.click(form.getByRole('button', { name: tStaff('menuPage.choice.details') }));
    const first = within(form.getAllByRole('listitem').at(0) ?? document.body);
    await user.click(first.getByRole('checkbox', { name: 'Picked already' }));
    await user.click(first.getByRole('checkbox', { name: 'Sold out' }));
    await user.click(save);
    await closed();
    expect(actions.saveChoiceAction).toHaveBeenCalledWith(
      DRAFT_ID,
      expect.objectContaining({
        name: 'Dip',
        min_select: 0,
        max_select: 1,
        options: [
          expect.objectContaining({
            name: 'Aioli',
            price_delta_cents: 150,
            is_default: true,
            is_available: false,
          }),
        ],
      }),
    );
    expect(actions.saveDishAction).not.toHaveBeenCalled();
    expect(await title('Margherita')).toBeInTheDocument();
  });

  it('can be one the menu has, in the order guests see them', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(row(/^Margherita/));
    await user.selectOptions(
      screen.getByRole('combobox', { name: tStaff('menuPage.dish.choices.use') }),
      'Extra toppings',
    );
    await user.click(button('Move Extra toppings up'));
    await user.click(saveDish());
    await waitFor(() => {
      expect(actions.saveDishAction.mock.calls[0]?.[1]).toMatchObject({
        choice_ids: [TOPPINGS.id, CRUST.id],
      });
    });
  });

  it('is deleted from every dish, after a question', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(row(/^Margherita/));
    await user.click(button('Edit Choose a crust'));
    await user.click(
      within(await dialog()).getByRole('button', { name: tStaff('menuPage.choice.delete') }),
    );
    const question = within(
      await screen.findByRole('dialog', { name: 'Delete "Choose a crust"?' }),
    );
    expect(question.getByText('It comes off 1 dish.')).toBeInTheDocument();
    await user.click(question.getByRole('button', { name: tStaff('menuPage.confirm.delete') }));
    await closed();
    expect(actions.deleteChoiceAction).toHaveBeenCalledWith(DRAFT_ID, CRUST.id);
  });
});

describe('publishing', () => {
  const publish = () => button(tStaff('menuPage.editor.publish'));
  const confirm = async () =>
    within(await dialog()).getByRole('button', { name: tStaff('menuPage.publish.confirm') });

  it('leads to the dishes that stop it', async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(publish());
    const stop = within(
      await screen.findByRole('dialog', { name: tStaff('menuPage.publish.blockedTitle') }),
    );
    expect(stop.getByText(tStaffPlural('menuPage.publish.noPrice', 1))).toBeInTheDocument();
    await user.click(stop.getByRole('button', { name: 'Diavola' }));
    expect(await title('Diavola')).toBeInTheDocument();
    expect(screen.getByText(tStaff('menuPage.dish.check'))).toBeInTheDocument();
    expect(actions.publishMenuAction).not.toHaveBeenCalled();
  });

  it('asks every time whether the allergens are right, then goes to the list of menus', async () => {
    const user = userEvent.setup();
    actions.publishMenuAction.mockResolvedValue({ ok: true, menu_id: LIVE_ID, version: 4 });
    render(editor({ draft: READY, links: { list: '/dashboard/menu', query: '?restaurant=b' } }));
    await user.click(publish());
    expect(await confirm()).toBeDisabled();
    // A dish that says nothing about allergens is worth a look, and no reason to stop.
    expect(screen.getByText(/1 dish has no allergens marked/)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: tStaff('menuPage.publish.check') }));
    await user.click(await confirm());
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith(`/dashboard/menu?restaurant=b&published=${LIVE_ID}`);
    });
    expect(actions.publishMenuAction).toHaveBeenCalledWith(DRAFT_ID, true);
    expect(track).toHaveBeenCalledWith('menu_published', {
      restaurant: 'bella-casa',
      first: false,
      dishes: 2,
    });
  });

  it('says why it was refused, and reads the menu again when it changed elsewhere', async () => {
    const user = userEvent.setup();
    render(editor({ draft: READY }));
    await user.click(publish());
    await user.click(screen.getByRole('checkbox', { name: tStaff('menuPage.publish.check') }));
    actions.publishMenuAction.mockResolvedValueOnce({ ok: false, error: 'name_taken' });
    await user.click(await confirm());
    expect(await screen.findByText(tStaff('menuPage.errors.nameTaken'))).toBeInTheDocument();
    expect(router.refresh).not.toHaveBeenCalled();
    actions.publishMenuAction.mockResolvedValueOnce({ ok: false, error: 'needs_review' });
    await user.click(await confirm());
    expect(await screen.findByText(tStaff('menuPage.errors.changed'))).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalledOnce();
  });
});

describe('checking dishes that were read from a file', () => {
  const ai = { source: 'ai', confirmed: false } as const;
  /** The price could not be read for certain. */
  const ARANCINI = { ...DIAVOLA, id: 'arancini', name: 'Arancini', base_price_cents: 900 };
  /** No price was found. */
  const CATCH = { ...DIAVOLA, id: 'catch', name: 'Catch of the day' };
  /** Marked vegan, and it names cheese. */
  const GARDEN = {
    ...DIAVOLA,
    id: 'garden',
    name: 'Garden pizza',
    base_price_cents: 2000,
    review_reasons: ['tags' as const],
    tags: [fakeTag('vegan', 'diet', ai), fakeTag('dairy', 'allergen', ai)],
  };
  const COFFEE = {
    ...ESPRESSO_DISH,
    id: 'coffee',
    name: 'Coffee',
    needs_review: true,
    review_reasons: ['sizes' as const],
  };
  const CRUSTY = {
    ...MARGHERITA,
    id: 'crusty',
    name: 'Crusty',
    needs_review: true,
    review_reasons: ['choices' as const, 'description' as const],
  };
  const draftOf = (...dishes: ReturnType<typeof fakeDraftDish>[]) => {
    const draft = fakeDraftMenu();
    const [pizze, drinks] = draft.sections;
    if (pizze === undefined || drinks === undefined) throw new Error('No sections');
    return { ...draft, sections: [{ ...pizze, items: [MARGHERITA, ...dishes] }, drinks] };
  };
  const right = (name: string) =>
    button(tStaff('menuPage.editor.review.rightNamed', { dish: name }));
  const price = (name: string) => box(tStaff('menuPage.editor.review.price', { dish: name }));
  const open = (
    dishes: ReturnType<typeof fakeDraftDish>[],
    props: Partial<MenuEditorProps> = {},
  ) => {
    window.history.replaceState(null, '', '/?show=check');
    return render(editor({ draft: draftOf(...dishes), ...props }));
  };
  /** The page as the server draws it again, without the dishes that were agreed with. */
  const saved = (view: ReturnType<typeof render>, ...left: ReturnType<typeof fakeDraftDish>[]) => {
    view.rerender(editor({ draft: draftOf(...left) }));
  };

  it('opens with them, and says what to look at', () => {
    open([ARANCINI, CATCH, GARDEN, COFFEE, CRUSTY], { importNotes: ['Page 2 is cut off.'] });
    const asked = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(screen.queryByRole('heading', { name: 'Margherita' })).not.toBeInTheDocument();
    expect(screen.getByText('Page 2 is cut off.')).toBeInTheDocument();
    for (const words of [
      'Is the price right?',
      'We found no price.',
      "Vegan doesn't go with dairy. Check both.",
      'Are the sizes and their prices right?',
      'Are the choices right?',
      'Is the description right?',
      // What it is asked about, spelled out, and what it contains, for the owner to see.
      'Single $3.50 · Double $4',
      'Choose a crust: Classic, Gluten-free +$3',
      'Contains gluten',
    ]) {
      expect(asked.some((text) => text.includes(words))).toBe(true);
    }
  });

  it('agrees with one, and goes on to the next before the answer is there', async () => {
    const user = userEvent.setup();
    let answer: (result: { ok: true }) => void = () => undefined;
    actions.markDishesReviewedAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const view = open([ARANCINI, COFFEE]);
    await user.click(right('Arancini'));
    expect(actions.markDishesReviewedAction).toHaveBeenCalledWith(DRAFT_ID, ['arancini']);
    expect(screen.queryByRole('heading', { name: 'Arancini' })).not.toBeInTheDocument();
    expect(right('Coffee')).toHaveFocus();
    // The page comes back from the server with the answer.
    await act(async () => {
      saved(view, COFFEE);
      answer({ ok: true });
      await Promise.resolve();
    });
    expect(right('Coffee')).toHaveFocus();
    expect(screen.getByText('1 dish is checked.')).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('menu_dishes_checked', {
      restaurant: 'bella-casa',
      dishes: 1,
      price: false,
    });

    await user.click(right('Coffee'));
    await act(async () => {
      saved(view);
      answer({ ok: true });
      await Promise.resolve();
    });
    expect(screen.getByText(tStaff('menuPage.editor.nothingToCheck'))).toHaveFocus();
  });

  it('saves a price right in the list', async () => {
    const user = userEvent.setup();
    open([ARANCINI, CATCH]);
    const save = (name: string) =>
      button(tStaff('menuPage.editor.review.savePriceNamed', { dish: name }));
    await user.click(save('Catch of the day'));
    expect(price('Catch of the day')).toHaveFocus();
    expect(price('Catch of the day')).toBeInvalid();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a price up to $100,000.');
    expect(actions.saveDishAction).not.toHaveBeenCalled();
    await user.type(price('Catch of the day'), '34{Enter}');
    expect(actions.saveDishAction).toHaveBeenCalledWith(
      DRAFT_ID,
      expect.objectContaining({ id: 'catch', section_id: PIZZE_ID, base_price_cents: 3400 }),
    );

    // Another price than the one that was read is saved, not agreed with.
    await user.clear(price('Arancini'));
    await user.type(price('Arancini'), '9.50');
    await user.click(save('Arancini'));
    expect(actions.saveDishAction).toHaveBeenLastCalledWith(
      DRAFT_ID,
      expect.objectContaining({ id: 'arancini', base_price_cents: 950 }),
    );
    expect(actions.markDishesReviewedAction).not.toHaveBeenCalled();
  });

  it('agrees with all that can be, and leaves the others', async () => {
    const user = userEvent.setup();
    const view = open([ARANCINI, CATCH, GARDEN, COFFEE]);
    await user.click(button('The other 2 look right'));
    expect(actions.markDishesReviewedAction).toHaveBeenCalledWith(DRAFT_ID, ['arancini', 'coffee']);
    saved(view, CATCH, GARDEN);
    expect(screen.getByText('2 dishes are checked.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /look right$/ })).not.toBeInTheDocument();
    // A price that is typed and not saved is nobody's to agree with.
    saved(view, ARANCINI, COFFEE, CRUSTY);
    expect(button('All 3 look right')).toBeInTheDocument();
    await user.type(price('Arancini'), '9');
    expect(button('The other 2 look right')).toBeInTheDocument();
  });

  it('brings a dish back when saving fails, and says so there', async () => {
    const user = userEvent.setup();
    open([ARANCINI, COFFEE]);
    actions.markDishesReviewedAction.mockRejectedValue(new Error('offline'));
    await user.click(right('Coffee'));
    const alert = await screen.findByRole('alert');
    expect(alert.closest('li')).toHaveTextContent('Coffee');
    expect(alert).toHaveTextContent(tStaff('menuPage.errors.failed'));
    await user.click(button('All 2 look right'));
    await waitFor(() => {
      expect(screen.getByRole('alert').closest('li')).toBeNull();
    });
  });

  it('opens a dish that cannot be right as it is', async () => {
    const user = userEvent.setup();
    open([GARDEN]);
    await user.click(button(tStaff('menuPage.editor.review.fixNamed', { dish: 'Garden pizza' })));
    expect(await title('Garden pizza')).toBeInTheDocument();
    expect(screen.getAllByText("Vegan doesn't go with dairy. Check both.").length).toBeGreaterThan(
      0,
    );
  });
});

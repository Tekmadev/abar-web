import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { MAX_MENUS } from '@tekmadev/abar-shared/menu-limits';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DRAFT_ID, fakeManagedMenu, LIVE_ID } from '@/test/menu-editor-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';

import { MenusPage, type MenusPageProps } from './menus-page';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const actions = vi.hoisted(() => ({
  createMenuAction: vi.fn(),
  deleteDraftAction: vi.fn(),
  editMenuAction: vi.fn(),
  takeDownMenuAction: vi.fn(),
}));
vi.mock('@/lib/dashboard/menu-actions', () => actions);

beforeEach(() => {
  for (const action of Object.values(actions)) {
    action.mockResolvedValue({ ok: true, menu_id: DRAFT_ID });
  }
});
afterEach(() => {
  vi.clearAllMocks();
});

const page = (props: Partial<MenusPageProps> = {}) => (
  <MenusPage
    restaurant={fakeManagedRestaurant()}
    menus={[fakeManagedMenu()]}
    timeZone="America/Toronto"
    links={{ list: '/dashboard/menu', query: '?restaurant=bella-casa' }}
    published={null}
    canImport={false}
    lastImport={null}
    setup="/dashboard/setup?restaurant=bella-casa"
    {...props}
  />
);
const editorUrl = `/dashboard/menu/${DRAFT_ID}?restaurant=bella-casa`;
const button = (name: string) => screen.getByRole('button', { name });
const BRUNCH = fakeManagedMenu({
  name: 'Brunch',
  live_menu_id: null,
  draft_menu_id: '5c1d2e3f-4a5b-4c6d-8e7f-000000000003',
  version: null,
  published_at: null,
  items: 1,
  needs_review: 1,
});

describe('the list of menus', () => {
  it('says which ones guests see, since when, and what is waiting', () => {
    const changed = fakeManagedMenu({ draft_menu_id: DRAFT_ID, needs_review: 2 });
    render(page({ menus: [changed, BRUNCH] }));
    const [dinner, brunch] = screen.getAllByRole('listitem');
    expect(dinner).toHaveTextContent('Live');
    expect(dinner).toHaveTextContent('26 dishes · Published December 11');
    expect(dinner).toHaveTextContent('Changes not published yet · 2 dishes to check');
    expect(brunch).toHaveTextContent('Not live');
    expect(brunch).toHaveTextContent('1 dish · Guests do not see it yet');
    expect(screen.getByRole('link', { name: 'See it as guests do: Dinner' })).toHaveAttribute(
      'href',
      `/dashboard/menu/${LIVE_ID}/preview?restaurant=bella-casa`,
    );
    expect(screen.queryByRole('link', { name: /Brunch/ })).not.toBeInTheDocument();
  });

  it('starts a first menu in one tap, under the same id when the answer was lost', async () => {
    const user = userEvent.setup();
    render(page({ menus: [] }));
    actions.createMenuAction.mockRejectedValueOnce(new Error('offline'));
    await user.click(button(tStaff('menuPage.empty.action')));
    expect(await screen.findByText(tStaff('menuPage.errors.failed'))).toBeInTheDocument();
    await user.click(button(tStaff('menuPage.empty.action')));
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(editorUrl);
    });
    const [first, second] = actions.createMenuAction.mock.calls;
    expect(first).toEqual(second);
    expect(first?.[2]).toBe('Main menu');
    expect(track).toHaveBeenCalledWith('menu_draft_opened', {
      restaurant: 'bella-casa',
      kind: 'new',
    });
  });

  it('offers to read a menu from files, where that is on', () => {
    const importUrl = '/dashboard/menu/import?restaurant=bella-casa';
    const { rerender } = render(page({ menus: [], canImport: true }));
    expect(screen.getByText(tStaff('menuPage.empty.importBody'))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bring in your menu' })).toHaveAttribute(
      'href',
      importUrl,
    );
    expect(button(tStaff('menuPage.empty.byHand'))).toBeInTheDocument();
    rerender(page({ canImport: true }));
    expect(screen.getByRole('link', { name: 'Bring in a menu' })).toHaveAttribute(
      'href',
      importUrl,
    );
    rerender(page());
    expect(screen.queryByRole('link', { name: 'Bring in a menu' })).not.toBeInTheDocument();
  });

  it('leads back to a menu that is being read, or that could not be', () => {
    const importUrl = `/dashboard/menu/import?restaurant=bella-casa&import=${DRAFT_ID}`;
    const { rerender } = render(page({ lastImport: { id: DRAFT_ID, status: 'reading' } }));
    expect(screen.getByText(tStaff('menuPage.imports.reading'))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: tStaff('menuPage.imports.see') })).toHaveAttribute(
      'href',
      importUrl,
    );
    rerender(page({ lastImport: { id: DRAFT_ID, status: 'failed' } }));
    expect(screen.getByText(tStaff('menuPage.imports.failed'))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: tStaff('menuPage.imports.why') })).toHaveAttribute(
      'href',
      importUrl,
    );
  });

  it('adds another one by name', async () => {
    const user = userEvent.setup();
    render(page());
    await user.click(button(tStaff('menuPage.add')));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByRole('textbox', { name: 'Name' }), 'Drinks');
    actions.createMenuAction.mockResolvedValueOnce({ ok: false, error: 'too_many' });
    await user.click(form.getByRole('button', { name: 'Add' }));
    expect(
      await form.findByText(tStaff('menuPage.errors.tooManyMenus', { max: MAX_MENUS })),
    ).toBeInTheDocument();
    await user.click(form.getByRole('button', { name: 'Add' }));
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(editorUrl);
    });
    // Closed, so it is not in the way on coming back to this page.
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('opens the draft of a live menu, or the one there already is', async () => {
    const user = userEvent.setup();
    const view = render(page());
    actions.editMenuAction.mockResolvedValueOnce({ ok: false, error: 'not_found' });
    await user.click(button('Edit menu: Dinner'));
    expect(await screen.findByText(tStaff('menuPage.errors.not_found'))).toBeInTheDocument();
    await user.click(button('Edit menu: Dinner'));
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(editorUrl);
    });
    expect(actions.editMenuAction).toHaveBeenCalledWith(LIVE_ID);
    view.unmount();
    vi.clearAllMocks();
    render(page({ menus: [fakeManagedMenu({ draft_menu_id: DRAFT_ID })] }));
    await user.click(button('Edit menu: Dinner'));
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(editorUrl);
    });
    expect(actions.editMenuAction).not.toHaveBeenCalled();
  });

  it.each([
    ['Take down Dinner', 'takeDown', 'takeDownMenuAction', LIVE_ID, 'takenDown', 'Dinner'],
    [
      'Throw away changes to Dinner',
      'discard',
      'deleteDraftAction',
      DRAFT_ID,
      'discarded',
      'Dinner',
    ],
    ['Delete Brunch', 'remove', 'deleteDraftAction', BRUNCH.draft_menu_id, 'removed', 'Brunch'],
  ] as const)('asks first: %s', async (name, what, action, id, done, menu) => {
    const user = userEvent.setup();
    render(page({ menus: [fakeManagedMenu({ draft_menu_id: DRAFT_ID }), BRUNCH] }));
    await user.click(button(name));
    const question = within(await screen.findByRole('dialog'));
    expect(question.getByText(tStaff(`menuPage.confirm.${what}Body`))).toBeInTheDocument();
    await user.click(question.getByRole('button', { name: tStaff('menuPage.cancel') }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(actions[action]).not.toHaveBeenCalled();
    await user.click(button(name));
    const confirm = tStaff(`menuPage.confirm.${what === 'remove' ? 'delete' : what}`);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: confirm }),
    );
    expect(await screen.findByText(tStaff(`menuPage.done.${done}`, { menu }))).toBeInTheDocument();
    expect(actions[action]).toHaveBeenCalledWith(id);
  });

  it('opens with the good news after publishing, and what it means for guests', async () => {
    const user = userEvent.setup();
    const view = render(page({ published: LIVE_ID }));
    const news = tStaff('menuPage.done.published', { menu: 'Dinner' });
    expect(screen.getByText(news)).toBeInTheDocument();
    const goOn = () => screen.queryByRole('link', { name: tStaff('dashboard.finishSetup') });
    expect(goOn()).not.toBeInTheDocument();
    await user.click(button('Dismiss'));
    expect(screen.queryByText(news)).not.toBeInTheDocument();
    // Published again, on a page that was kept meanwhile.
    view.rerender(page({ published: LIVE_ID, menus: [fakeManagedMenu({ version: 4 })] }));
    expect(screen.getByText(news)).toBeInTheDocument();
    view.unmount();
    render(
      page({ published: LIVE_ID, restaurant: { ...fakeManagedRestaurant(), status: 'draft' } }),
    );
    expect(
      screen.getByText(tStaff('menuPage.done.publishedDraft', { menu: 'Dinner' })),
    ).toBeInTheDocument();
    // Not open yet, so it leads on to the rest of the setup.
    expect(goOn()).toHaveAttribute('href', expect.stringContaining('/setup'));
  });
});

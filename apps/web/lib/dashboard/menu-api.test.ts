/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CRUST,
  DRAFT_ID,
  fakeDraftDish,
  fakeDraftMenu,
  fakeManagedMenu,
  LIVE_ID,
  LUNCH,
  PIZZE_ID,
} from '@/test/menu-editor-fixture';
import { seedMenu, seedProfile } from '@/test/restaurant-fixture';

import * as api from './menu-api';
import { checkDish, checkTime, typedDish, typedTime } from './menu-flow';

vi.mock('@/lib/env/public', () => ({
  publicEnv: {
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  },
}));

const fetchMock = vi.fn<typeof fetch>();
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const respond = (body: unknown, status = 200) => {
  fetchMock.mockImplementation(() => Promise.resolve(answer(body, status)));
};
function callAt(index: number) {
  const [url, init] = fetchMock.mock.calls.at(index) ?? [];
  const address = new URL(url as string | URL);
  const headers = new Headers(init?.headers);
  return {
    method: init?.method,
    path: address.pathname.replace('/rest/v1/', ''),
    filters: Object.fromEntries(address.searchParams),
    authorization: headers.get('authorization'),
    prefer: headers.get('prefer'),
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
  };
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const RESTAURANT = fakeDraftMenu().restaurant_id;
const DISH = fakeDraftDish();

describe('reading menus', () => {
  it('reads as the person signed in', async () => {
    respond([fakeManagedMenu()]);
    await expect(api.getManagedMenus('token', RESTAURANT)).resolves.toEqual([fakeManagedMenu()]);
    expect(callAt(0)).toMatchObject({
      method: 'POST',
      path: 'rpc/get_managed_menus',
      authorization: 'Bearer token',
      body: { p_restaurant_id: RESTAURANT },
    });
  });

  it('reads a draft, or that there is none', async () => {
    respond(fakeDraftMenu());
    await expect(api.getDraftMenu('token', DRAFT_ID)).resolves.toEqual(fakeDraftMenu());
    respond(null);
    await expect(api.getDraftMenu('token', DRAFT_ID)).resolves.toBeNull();
    await expect(api.getMenuPreview('token', DRAFT_ID)).resolves.toBeNull();
    expect(callAt(-1)).toMatchObject({
      path: 'rpc/get_menu_preview',
      body: { p_menu_id: DRAFT_ID },
    });
  });

  it('previews a menu in the shape guests read', async () => {
    const menu = seedMenu('bella-casa');
    respond(menu);
    await expect(api.getMenuPreview('token', LIVE_ID)).resolves.toEqual(menu);
  });

  it('reads the times, currency and time zone of one restaurant', async () => {
    respond([LUNCH]);
    await expect(api.getServingWindows('token', RESTAURANT)).resolves.toEqual([LUNCH]);
    expect(callAt(-1)).toMatchObject({
      path: 'availability_windows',
      filters: { restaurant_id: `eq.${RESTAURANT}` },
    });
    respond([{ currency: 'CAD', timezone: 'America/Toronto' }]);
    await expect(api.getRestaurantLocale('token', RESTAURANT)).resolves.toEqual({
      currency: 'CAD',
      timezone: 'America/Toronto',
    });
    respond([]);
    await expect(api.getRestaurantLocale('token', RESTAURANT)).rejects.toMatchObject({
      failure: 'unavailable',
    });
  });

  it('reads the restaurant for a preview, and nobody can order from it', async () => {
    const { welcome_offer, menu_chat, ...row } = seedProfile('bella-casa');
    expect([welcome_offer, menu_chat]).not.toContain(null);
    // A column guests never read stays out.
    respond([{ ...row, created_by: 'someone' }]);
    await expect(api.getPreviewProfile('token', row.id)).resolves.toEqual({
      ...row,
      status: 'draft',
      welcome_offer: null,
      menu_chat: false,
    });
    expect(callAt(-1).filters.select).toBe('*');
    // A database from before a column of the profile.
    const { halal_certified_by: _, ...before } = row;
    respond([before]);
    await expect(api.getPreviewProfile('token', row.id)).resolves.toMatchObject({
      halal_certified_by: null,
    });
  });
});

describe('changing menus', () => {
  it('opens, copies and takes down a menu', async () => {
    respond({ ok: true, menu_id: DRAFT_ID });
    const opened = { ok: true, menu_id: DRAFT_ID };
    const input = { restaurantId: RESTAURANT, menuId: DRAFT_ID, name: 'Brunch' };
    await expect(api.createMenu('token', input)).resolves.toEqual(opened);
    expect(callAt(-1).body).toEqual({
      p_restaurant_id: RESTAURANT,
      p_menu_id: DRAFT_ID,
      p_name: 'Brunch',
    });
    await expect(api.editMenu('token', LIVE_ID)).resolves.toEqual(opened);
    expect(callAt(-1)).toMatchObject({ path: 'rpc/edit_menu', body: { p_menu_id: LIVE_ID } });
    await expect(api.takeDownMenu('token', LIVE_ID)).resolves.toEqual(opened);
    expect(callAt(-1).path).toBe('rpc/take_down_menu');
  });

  it('renames a draft, and only a draft', async () => {
    respond([{ id: DRAFT_ID }]);
    await expect(api.renameMenu('token', DRAFT_ID, 'Supper')).resolves.toEqual({ ok: true });
    expect(callAt(-1)).toMatchObject({
      method: 'PATCH',
      path: 'menus',
      filters: { id: `eq.${DRAFT_ID}`, status: 'eq.draft' },
      prefer: 'return=representation',
      body: { name: 'Supper' },
    });
    respond([]);
    await expect(api.renameMenu('token', LIVE_ID, 'Supper')).resolves.toEqual({
      ok: false,
      error: 'no_draft',
    });
    respond({ code: '23505', message: 'duplicate key value' }, 409);
    await expect(api.renameMenu('token', DRAFT_ID, 'Lunch')).resolves.toEqual({
      ok: false,
      error: 'name_taken',
    });
    respond({ message: 'Boom' }, 500);
    await expect(api.renameMenu('token', DRAFT_ID, 'Lunch')).rejects.toMatchObject({
      failure: 'unavailable',
    });
  });

  it('deletes by id, and one that is gone already is no problem', async () => {
    respond([]);
    await expect(api.deleteDraft('token', DRAFT_ID)).resolves.toEqual({ ok: true });
    expect(callAt(-1)).toMatchObject({
      method: 'DELETE',
      path: 'menus',
      filters: { id: `eq.${DRAFT_ID}`, status: 'eq.draft' },
      body: undefined,
    });
    await api.deleteSection('token', PIZZE_ID);
    expect(callAt(-1)).toMatchObject({ method: 'DELETE', path: 'menu_sections' });
    await api.deleteDish('token', DISH.id);
    expect(callAt(-1)).toMatchObject({
      method: 'DELETE',
      path: 'menu_items',
      filters: { id: `eq.${DISH.id}` },
    });
  });

  it("puts a photo on a dish of the photo's own restaurant, or takes it off", async () => {
    respond([{ id: DISH.id }]);
    const path = `${RESTAURANT}/items/${DRAFT_ID}`;
    await expect(
      api.setDishPhoto('token', DISH.id, { path, restaurantId: RESTAURANT }),
    ).resolves.toEqual({ ok: true });
    expect(callAt(-1)).toMatchObject({
      method: 'PATCH',
      path: 'menu_items',
      filters: { id: `eq.${DISH.id}`, restaurant_id: `eq.${RESTAURANT}` },
      prefer: 'return=representation',
      body: { photo_path: path },
    });
    await api.setDishPhoto('token', DISH.id, null);
    expect(callAt(-1).filters).not.toHaveProperty('restaurant_id');
    expect(callAt(-1).body).toEqual({ photo_path: null });
    // Not this restaurant's dish, or one that is gone.
    respond([]);
    await expect(api.setDishPhoto('token', DISH.id, null)).resolves.toEqual({
      ok: false,
      error: 'not_found',
    });
  });

  it('finds the photos of a dish or a section, and which are still on a menu', async () => {
    const photo = { restaurant_id: RESTAURANT, photo_path: `${RESTAURANT}/items/${DRAFT_ID}` };
    respond([photo]);
    await expect(api.photosIn('token', { dish: DISH.id })).resolves.toEqual([photo]);
    expect(callAt(-1).filters).toMatchObject({
      id: `eq.${DISH.id}`,
      photo_path: 'not.is.null',
    });
    await api.photosIn('token', { section: PIZZE_ID });
    expect(callAt(-1).filters).toMatchObject({ section_id: `eq.${PIZZE_ID}` });
    await expect(api.photosInUse('token', [photo.photo_path, 'x/items/y'])).resolves.toEqual(
      new Set([photo.photo_path]),
    );
    expect(callAt(-1).filters.photo_path).toBe(`in.("${photo.photo_path}","x/items/y")`);
  });

  it('publishes with what the owner said about the allergens', async () => {
    respond({ ok: false, error: 'needs_review', item_ids: [DISH.id] });
    await expect(api.publishMenu('token', DRAFT_ID, false)).resolves.toEqual({
      ok: false,
      error: 'needs_review',
      item_ids: [DISH.id],
    });
    expect(callAt(-1).body).toEqual({ p_menu_id: DRAFT_ID, p_allergens_checked: false });
  });

  it('saves what is on a draft, each with its own function', async () => {
    respond({ ok: true });
    const { dish } = checkDish(DISH.id, typedDish(DISH, PIZZE_ID));
    const section = { id: PIZZE_ID, name: 'Pizze', description: null, availability_id: null };
    const order = [{ section_id: PIZZE_ID, item_ids: [DISH.id] }];
    for (const [call, name, body] of [
      [api.saveSection('token', DRAFT_ID, section), 'save_menu_section', { p_section: section }],
      [api.saveDish('token', DRAFT_ID, dish), 'save_menu_item', { p_item: dish }],
      [api.saveChoice('token', DRAFT_ID, CRUST), 'save_menu_choice', { p_choice: CRUST }],
      [
        api.deleteChoice('token', DRAFT_ID, CRUST.id),
        'delete_menu_choice',
        { p_choice_id: CRUST.id },
      ],
      [api.sortMenu('token', DRAFT_ID, order), 'sort_menu', { p_order: order }],
    ] as const) {
      await expect(call).resolves.toEqual({ ok: true });
      const sent = fetchMock.mock.calls
        .map((_, index) => callAt(index))
        .find(({ path }) => path === `rpc/${name}`);
      expect(sent?.body).toEqual({ p_menu_id: DRAFT_ID, ...body });
    }
  });

  it('says what the kitchen says, for guests at once', async () => {
    const until = '2026-12-20T10:00:00Z';
    respond({ ok: true, is_available: true, sold_out_until: until });
    await expect(api.setDishAvailability('token', DISH.id, 'sold_out_today')).resolves.toEqual({
      ok: true,
      is_available: true,
      sold_out_until: until,
    });
    expect(callAt(-1).body).toEqual({ p_item_id: DISH.id, p_state: 'sold_out_today' });
  });

  it('changes a time, or adds it when there is none with its id', async () => {
    const { window } = checkTime(typedTime(LUNCH));
    const { id, ...times } = window;
    respond([{ id }]);
    await expect(api.saveServingWindow('token', RESTAURANT, window)).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(callAt(0)).toMatchObject({
      method: 'PATCH',
      filters: { id: `eq.${id}`, restaurant_id: `eq.${RESTAURANT}` },
      body: times,
    });
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(answer([])).mockResolvedValueOnce(answer([{ id }], 201));
    await expect(api.saveServingWindow('token', RESTAURANT, window)).resolves.toEqual({ ok: true });
    expect(callAt(1)).toMatchObject({
      method: 'POST',
      path: 'availability_windows',
      body: { id, restaurant_id: RESTAURANT, ...times },
    });
  });
});

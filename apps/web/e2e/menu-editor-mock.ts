/**
 * Editing and publishing a menu in the Supabase stand-in (supabase-mock.ts): the functions of
 * docs/DATA_MODEL.md, "Editing and publishing a menu", and the few rows the editor changes
 * directly, for the restaurants a test made (setup-mock.ts).
 *
 * `POST /mock/menus` (`{ "phone", "restaurant", "review" }`, with the key) makes such a restaurant
 * with Bella Casa's menu, live; `review` names dishes whose allergens the AI read and nobody
 * agreed to yet, as an import leaves them. It answers with the owner's session and the slug.
 */
import { randomUUID } from 'node:crypto';

import { tagKind } from '@tekmadev/abar-shared/constants';
import { MAX_MENUS } from '@tekmadev/abar-shared/menu-limits';
import type {
  DraftChoice,
  DraftDish,
  DraftSection,
  ManagedMenu,
  MenuChoiceInput,
  MenuDishInput,
  MenuImportProgress,
  MenuImportResult,
  MenuOrderInput,
  MenuSectionInput,
  PublishedMenu,
  ServingWindow,
} from '@tekmadev/abar-shared/schemas';

interface MockMenu {
  id: string;
  restaurantId: string;
  name: string;
  live: boolean;
  /** The live menu a draft was copied from. */
  draftOf: string | null;
  version: number | null;
  publishedAt: string | null;
  /** The import a menu was read by (menu-import-mock.ts). */
  importId: string | null;
  sections: DraftSection[];
  choices: DraftChoice[];
}

export interface MenuEditorState {
  menus: MockMenu[];
  windows: (ServingWindow & { restaurant_id: string })[];
}
export const newMenuEditorState = (): MenuEditorState => ({ menus: [], windows: [] });

export interface MockMenuRestaurant {
  id: string;
  currency: string;
  timezone: string;
}

type Answer = readonly [number, unknown];
type Args = Record<string, unknown>;

const ok: Answer = [200, { ok: true }];
const no = (error: string, details: object = {}): Answer => [200, { ok: false, error, ...details }];
const notMine: Answer = [403, { code: '42501', message: 'permission denied' }];
const tidy = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const dishesOf = (menu: MockMenu) => menu.sections.flatMap((section) => section.items);

/** The functions of the editor, and the rows it changes itself. */
export const MENU_EDITOR_ROUTES =
  'menus|menu_sections|menu_items|availability_windows|rpc/(?:get_managed_menus|get_draft_menu|get_menu_preview|create_menu|edit_menu|take_down_menu|save_menu_section|save_menu_item|mark_dishes_reviewed|save_menu_choice|delete_menu_choice|sort_menu|publish_menu|set_dish_availability)';

export function answerMenuEditor(
  state: MenuEditorState,
  /** The restaurants the caller runs. */
  restaurants: readonly MockMenuRestaurant[],
  name: string,
  method: string | undefined,
  url: URL,
  args: Args,
): Answer {
  const runs = (id: unknown) => restaurants.find((restaurant) => restaurant.id === id);
  const mine = (id: unknown) =>
    state.menus.find((menu) => menu.id === id && runs(menu.restaurantId) !== undefined);
  if (!name.startsWith('rpc/')) return answerRows(state, restaurants, name, method, url, args);

  const menu = mine(args.p_menu_id);
  const draft = menu?.live === false ? menu : undefined;
  switch (name) {
    case 'rpc/get_managed_menus':
      return runs(args.p_restaurant_id) === undefined
        ? notMine
        : [200, managedMenus(state, String(args.p_restaurant_id))];
    case 'rpc/get_draft_menu':
      return [
        200,
        draft === undefined
          ? null
          : {
              id: draft.id,
              restaurant_id: draft.restaurantId,
              name: draft.name,
              live_menu_id: draft.draftOf,
              import_id: draft.importId,
              updated_at: new Date().toISOString(),
              sections: draft.sections,
              choices: draft.choices,
            },
      ];
    case 'rpc/get_menu_preview': {
      const restaurant = runs(menu?.restaurantId);
      return [
        200,
        menu === undefined || restaurant === undefined
          ? null
          : asPublished(state, restaurant, menu),
      ];
    }
    case 'rpc/create_menu': {
      if (runs(args.p_restaurant_id) === undefined) return notMine;
      if (menu !== undefined) return [200, { ok: true, menu_id: menu.id }];
      const own = managedMenus(state, String(args.p_restaurant_id));
      const called = tidy(args.p_name);
      if (own.some((each) => each.name.toLowerCase() === called.toLowerCase())) {
        return no('name_taken');
      }
      if (own.length >= MAX_MENUS) return no('too_many');
      state.menus.push({
        id: String(args.p_menu_id),
        restaurantId: String(args.p_restaurant_id),
        name: called,
        live: false,
        draftOf: null,
        version: null,
        publishedAt: null,
        importId: null,
        sections: [],
        choices: [],
      });
      return [200, { ok: true, menu_id: args.p_menu_id }];
    }
    case 'rpc/edit_menu': {
      if (menu === undefined) return no('not_found');
      if (!menu.live) return [200, { ok: true, menu_id: menu.id }];
      return [200, { ok: true, menu_id: draftFrom(state, menu).id }];
    }
    case 'rpc/take_down_menu': {
      if (menu?.live !== true) return no('not_found');
      const left = draftFrom(state, menu);
      left.draftOf = null;
      for (const dish of dishesOf(left)) dish.live_item_id = null;
      state.menus = state.menus.filter((each) => each !== menu);
      return [200, { ok: true, menu_id: left.id }];
    }
    case 'rpc/set_dish_availability': {
      const item = state.menus
        .filter((each) => runs(each.restaurantId) !== undefined)
        .flatMap(dishesOf)
        .find((dish) => dish.id === args.p_item_id);
      if (item === undefined) return no('not_found');
      const liveId = item.live_item_id ?? item.id;
      const set = {
        is_available: args.p_state !== 'unavailable',
        sold_out_until:
          args.p_state === 'sold_out_today'
            ? new Date(Date.now() + 8 * 3_600_000).toISOString()
            : null,
      };
      for (const dish of state.menus.flatMap(dishesOf)) {
        if (dish.id === liveId || dish.live_item_id === liveId) Object.assign(dish, set);
      }
      return [200, { ok: true, ...set }];
    }
    default:
      return draft === undefined ? no('no_draft') : changeDraft(state, draft, name, args);
  }
}

/** What an owner does to a draft. */
function changeDraft(state: MenuEditorState, draft: MockMenu, name: string, args: Args): Answer {
  switch (name) {
    case 'rpc/save_menu_section': {
      const input = args.p_section as MenuSectionInput;
      const section = draft.sections.find(({ id }) => id === input.id);
      if (section === undefined) draft.sections.push({ ...input, items: [] });
      else Object.assign(section, input);
      return ok;
    }
    case 'rpc/save_menu_item': {
      const { section_id, tags, ...input } = args.p_item as MenuDishInput;
      const section = draft.sections.find(({ id }) => id === section_id);
      if (section === undefined) return no('not_found');
      const from = draft.sections.find(({ items }) => items.some(({ id }) => id === input.id));
      const before = from?.items.find(({ id }) => id === input.id);
      const dish: DraftDish = {
        live_item_id: null,
        photo_path: null,
        is_available: true,
        sold_out_until: null,
        ai_confidence: null,
        ...before,
        ...input,
        needs_review: false,
        review_reasons: [],
        tags: tags.map(({ code, status, confirmed }) => {
          const last = before?.tags.find((tag) => tag.code === code && tag.status === status);
          return last !== undefined && !last.confirmed && !confirmed
            ? last
            : { code, kind: tagKind(code), status, source: 'owner', confirmed: true };
        }),
      };
      if (from === section && before !== undefined) {
        section.items.splice(section.items.indexOf(before), 1, dish);
      } else {
        if (from !== undefined) from.items = from.items.filter((each) => each !== before);
        section.items.push(dish);
      }
      return ok;
    }
    case 'rpc/mark_dishes_reviewed': {
      const ids = args.p_item_ids as string[];
      for (const dish of dishesOf(draft)) {
        if (ids.includes(dish.id)) Object.assign(dish, { needs_review: false, review_reasons: [] });
      }
      return ok;
    }
    case 'rpc/save_menu_choice': {
      const input = args.p_choice as MenuChoiceInput;
      const choice = draft.choices.find(({ id }) => id === input.id);
      if (choice === undefined) draft.choices.push(input);
      else Object.assign(choice, input);
      return ok;
    }
    case 'rpc/delete_menu_choice': {
      draft.choices = draft.choices.filter(({ id }) => id !== args.p_choice_id);
      for (const dish of dishesOf(draft)) {
        dish.choice_ids = dish.choice_ids.filter((id) => id !== args.p_choice_id);
      }
      return ok;
    }
    case 'rpc/sort_menu': {
      const order = args.p_order as MenuOrderInput;
      const dishes = new Map(dishesOf(draft).map((dish) => [dish.id, dish]));
      draft.sections = order.flatMap(({ section_id, item_ids }) => {
        const section = draft.sections.find(({ id }) => id === section_id);
        const items = item_ids.flatMap((id) => dishes.get(id) ?? []);
        return section === undefined ? [] : [{ ...section, items }];
      });
      return ok;
    }
    default:
      return publish(state, draft, args.p_allergens_checked === true);
  }
}

function publish(state: MenuEditorState, draft: MockMenu, checked: boolean): Answer {
  const dishes = dishesOf(draft);
  const ids = (wrong: (dish: DraftDish) => boolean) => dishes.filter(wrong).map(({ id }) => id);
  if (dishes.length === 0) return no('empty');
  const noPrice = ids((dish) => dish.base_price_cents === null && dish.variants.length === 0);
  if (noPrice.length > 0) return no('no_price', { item_ids: noPrice });
  const review = ids((dish) => dish.needs_review);
  if (review.length > 0) return no('needs_review', { item_ids: review });
  if (!checked) return no('allergens_not_checked');
  const live = state.menus.find(({ id }) => id === draft.draftOf);
  const published: MockMenu = {
    ...draft,
    id: live?.id ?? randomUUID(),
    live: true,
    draftOf: null,
    version: (live?.version ?? 0) + 1,
    publishedAt: new Date().toISOString(),
    // A dish guests knew keeps the id they know it by.
    sections: draft.sections.map((section) => ({
      ...section,
      items: section.items.map((dish) => ({
        ...dish,
        id: dish.live_item_id ?? dish.id,
        live_item_id: null,
      })),
    })),
  };
  state.menus = [...state.menus.filter((menu) => menu !== draft && menu !== live), published];
  return [200, { ok: true, menu_id: published.id, version: published.version }];
}

/** The draft of a live menu: the one there is, or a copy under ids of its own. */
function draftFrom(state: MenuEditorState, live: MockMenu): MockMenu {
  const open = state.menus.find(({ draftOf }) => draftOf === live.id);
  if (open !== undefined) return open;
  const choiceIds = new Map(live.choices.map(({ id }) => [id, randomUUID()]));
  const draft: MockMenu = {
    ...live,
    id: randomUUID(),
    live: false,
    draftOf: live.id,
    choices: live.choices.map((choice) => ({
      ...choice,
      id: choiceIds.get(choice.id) ?? choice.id,
      options: choice.options.map((option) => ({ ...option, id: randomUUID() })),
    })),
    sections: live.sections.map((section) => ({
      ...section,
      id: randomUUID(),
      items: section.items.map((dish) => ({
        ...dish,
        id: randomUUID(),
        live_item_id: dish.id,
        variants: dish.variants.map((size) => ({ ...size, id: randomUUID() })),
        choice_ids: dish.choice_ids.map((id) => choiceIds.get(id) ?? id),
      })),
    })),
  };
  state.menus.push(draft);
  return draft;
}

function managedMenus(state: MenuEditorState, restaurantId: string): ManagedMenu[] {
  const own = state.menus.filter((menu) => menu.restaurantId === restaurantId);
  return own
    .filter((menu) => menu.live || menu.draftOf === null)
    .map((menu) => {
      const draft = menu.live ? own.find(({ draftOf }) => draftOf === menu.id) : menu;
      const dishes = dishesOf(draft ?? menu);
      return {
        name: draft?.name ?? menu.name,
        live_menu_id: menu.live ? menu.id : null,
        draft_menu_id: draft?.id ?? null,
        version: menu.version,
        published_at: menu.publishedAt,
        items: dishes.length,
        needs_review: dishes.filter((dish) => dish.needs_review).length,
      };
    });
}

function asPublished(
  state: MenuEditorState,
  restaurant: MockMenuRestaurant,
  menu: MockMenu,
): PublishedMenu {
  return {
    restaurant_id: restaurant.id,
    currency: restaurant.currency,
    timezone: restaurant.timezone,
    menus: [
      {
        id: menu.id,
        name: menu.name,
        version: menu.version ?? 1,
        published_at: menu.publishedAt ?? new Date().toISOString(),
        sections: menu.sections
          .filter(({ items }) => items.length > 0)
          .map(({ id, name, description, availability_id, items }) => ({
            id,
            name,
            description,
            availability: state.windows.find((window) => window.id === availability_id) ?? null,
            items: items.map(({ choice_ids, tags, ...dish }) => ({
              ...dish,
              modifier_groups: choice_ids.flatMap(
                (choiceId) => menu.choices.find((choice) => choice.id === choiceId) ?? [],
              ),
              tags: tags
                .filter(({ confirmed }) => confirmed)
                .map(({ code, kind, status }) => ({ code, kind, status })),
              allergens_unconfirmed: tags.some(
                ({ kind, confirmed }) => kind === 'allergen' && !confirmed,
              ),
            })),
          })),
      },
    ],
  };
}

/** What opening a restaurant asks about its menus (opening-mock.ts). */
export const menuFacts = (state: MenuEditorState, restaurantId: string) => {
  const own = state.menus.filter((menu) => menu.restaurantId === restaurantId);
  return {
    published: own.some((menu) => menu.live && dishesOf(menu).length > 0),
    draft: own.some((menu) => !menu.live),
  };
};

/** `get_published_menu`: every live menu of a restaurant, as guests get it. */
export function guestMenus(state: MenuEditorState, restaurant: MockMenuRestaurant): PublishedMenu {
  const live = state.menus.filter((menu) => menu.live && menu.restaurantId === restaurant.id);
  return {
    restaurant_id: restaurant.id,
    currency: restaurant.currency,
    timezone: restaurant.timezone,
    menus: live.flatMap((menu) => asPublished(state, restaurant, menu).menus),
  };
}

/** Rows the editor reads or changes itself, with what row level security lets its owner do. */
function answerRows(
  state: MenuEditorState,
  restaurants: readonly MockMenuRestaurant[],
  table: string,
  method: string | undefined,
  url: URL,
  body: Args,
): Answer {
  const runs = (id: string) => restaurants.some((restaurant) => restaurant.id === id);
  const filter = (column: string) => url.searchParams.get(column)?.replace(/^eq\./, '');
  const id = filter('id');
  if (table === 'availability_windows') {
    if (method === 'POST') {
      if (!runs(String(body.restaurant_id))) return notMine;
      state.windows.push(body as unknown as MenuEditorState['windows'][number]);
      return [201, [body]];
    }
    const found = state.windows.filter(
      (window) =>
        runs(window.restaurant_id) &&
        window.restaurant_id === filter('restaurant_id') &&
        (id === undefined || window.id === id),
    );
    if (method === 'PATCH') for (const window of found) Object.assign(window, body);
    return [200, found];
  }
  if (table === 'menu_items' && method === 'GET') {
    // The photos of a dish or a section, or which of some photos are on a dish of any menu.
    const photo = url.searchParams.get('photo_path') ?? '';
    const rows = state.menus
      .filter((menu) => runs(menu.restaurantId))
      .flatMap((menu) =>
        menu.sections.flatMap((section) =>
          section.items.map((dish) => ({ dish, section, restaurant_id: menu.restaurantId })),
        ),
      )
      .filter(
        ({ dish, section }) =>
          dish.photo_path !== null &&
          (id === undefined || dish.id === id) &&
          (filter('section_id') ?? section.id) === section.id &&
          (!photo.startsWith('in.') || photo.includes(`"${dish.photo_path}"`)),
      );
    return [
      200,
      rows.map(({ dish, restaurant_id }) => ({ restaurant_id, photo_path: dish.photo_path })),
    ];
  }
  // The rest is a draft's, and only a draft's.
  for (const menu of state.menus) {
    if (menu.live || !runs(menu.restaurantId)) continue;
    if (table === 'menus' && menu.id === id) {
      if (method === 'DELETE') state.menus = state.menus.filter((each) => each !== menu);
      else {
        const taken = managedMenus(state, menu.restaurantId).some(
          (each) =>
            each.draft_menu_id !== menu.id &&
            each.name.toLowerCase() === tidy(body.name).toLowerCase(),
        );
        if (taken) return [409, { code: '23505', message: 'duplicate key value' }];
        menu.name = tidy(body.name);
      }
      return [200, [{ id }]];
    }
    if (table === 'menu_items' && method === 'PATCH') {
      const dish = dishesOf(menu).find((each) => each.id === id);
      if (dish === undefined) continue;
      if ((filter('restaurant_id') ?? menu.restaurantId) !== menu.restaurantId) return [200, []];
      dish.photo_path = typeof body.photo_path === 'string' ? body.photo_path : null;
      return [200, [{ id }]];
    }
    if (method !== 'DELETE') continue;
    if (table === 'menu_sections' && menu.sections.some((section) => section.id === id)) {
      menu.sections = menu.sections.filter((section) => section.id !== id);
      return [200, [{ id }]];
    }
    for (const section of menu.sections) {
      if (table !== 'menu_items' || !section.items.some((dish) => dish.id === id)) continue;
      section.items = section.items.filter((dish) => dish.id !== id);
      return [200, [{ id }]];
    }
  }
  return [200, []];
}

/** A live menu for a test's own restaurant, copied from a published one. */
export function addLiveMenu(
  state: MenuEditorState,
  restaurantId: string,
  menu: PublishedMenu,
  review: readonly string[],
): void {
  const [entry] = menu.menus;
  if (entry === undefined) return;
  const choices = new Map<string, DraftChoice>();
  const live: MockMenu = {
    id: randomUUID(),
    restaurantId,
    name: entry.name,
    live: true,
    draftOf: null,
    version: entry.version,
    publishedAt: entry.published_at,
    importId: null,
    sections: entry.sections.map(({ availability, items, ...section }) => {
      let availability_id: string | null = null;
      if (availability !== null) {
        availability_id = randomUUID();
        state.windows.push({ ...availability, id: availability_id, restaurant_id: restaurantId });
      }
      return {
        id: randomUUID(),
        name: section.name,
        description: section.description,
        availability_id,
        items: items.map(({ modifier_groups, tags, allergens_unconfirmed, ...dish }) => {
          for (const choice of modifier_groups) choices.set(choice.id, choice);
          const read = review.includes(dish.name);
          return {
            ...dish,
            id: randomUUID(),
            live_item_id: null,
            photo_path: null,
            needs_review: read,
            review_reasons: read ? ['price'] : [],
            ai_confidence: read ? 0.6 : null,
            choice_ids: modifier_groups.map((choice) => choice.id),
            tags: tags.map((tag) => ({
              ...tag,
              source: read || allergens_unconfirmed ? ('ai' as const) : ('owner' as const),
              confirmed: !read,
            })),
          };
        }),
      };
    }),
    choices: [],
  };
  live.choices = [...choices.values()];
  state.menus.push(live);
}

/** The drafts an import became, as `finish_menu_import` writes them: every tag unconfirmed. */
export function addImportedMenus(
  state: MenuEditorState,
  restaurantId: string,
  importId: string,
  result: MenuImportResult,
): string[] {
  for (const menu of result.menus) {
    const taken = managedMenus(state, restaurantId).map(({ name }) => name.toLowerCase());
    let { name } = menu;
    for (let n = 2; taken.includes(name.toLowerCase()); n += 1) name = `${menu.name} ${String(n)}`;
    state.menus.push({
      id: menu.id,
      restaurantId,
      name,
      live: false,
      draftOf: null,
      version: null,
      publishedAt: null,
      importId,
      sections: menu.sections.map((section) => ({
        ...section,
        availability_id: null,
        items: section.items.map((dish) => ({
          ...dish,
          live_item_id: null,
          photo_path: null,
          is_available: true,
          sold_out_until: null,
          needs_review: dish.review_reasons.length > 0,
          variants: dish.variants.map((size, index) => ({ ...size, is_default: index === 0 })),
          tags: dish.tags.map(({ code, status }) => ({
            code,
            kind: tagKind(code),
            status,
            source: 'ai',
            confirmed: false,
          })),
        })),
      })),
      choices: menu.choices.map((choice) => ({
        ...choice,
        free_quantity: 0,
        options: choice.options.map((option) => ({
          ...option,
          is_default: false,
          is_available: true,
        })),
      })),
    });
  }
  return result.menus.map(({ id }) => id);
}

/** The drafts of an import that are still there, as `get_menu_import` counts them. */
export const importedMenus = (
  state: MenuEditorState,
  importId: string,
): MenuImportProgress['menus'] =>
  state.menus
    .filter((menu) => menu.importId === importId && !menu.live)
    .map((menu) => ({
      id: menu.id,
      name: menu.name,
      items: dishesOf(menu).length,
      needs_review: dishesOf(menu).filter((dish) => dish.needs_review).length,
    }));

import { describe, expect, it } from 'vitest';

import {
  DraftMenu,
  MenuImportFiles,
  MenuImportProgress,
  MenuImportResult,
  StartMenuImportResult,
} from '.';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const carbonara = {
  id: id(10),
  name: 'Carbonara',
  description: 'Egg, pecorino, guanciale',
  base_price_cents: 2200,
  variants: [],
  choice_ids: [id(20)],
  tags: [{ code: 'egg', status: 'contains' }],
  badges: ['popular'],
  extras: { portion: 'Serves one' },
  ai_confidence: 0.83,
  review_reasons: ['price'],
};
const menu = {
  id: id(1),
  name: 'Dinner',
  choices: [
    {
      id: id(20),
      name: 'Add',
      min_select: 0,
      max_select: null,
      options: [{ id: id(21), name: 'Truffle', price_delta_cents: 500 }],
    },
  ],
  sections: [{ id: id(2), name: 'Pasta', description: null, items: [carbonara] }],
};

describe('MenuImportResult', () => {
  const read = (fields: object) =>
    MenuImportResult.safeParse({ menus: [{ ...menu, ...fields }], notes: [] }).success;
  const withDish = (fields: object) =>
    read({ sections: [{ ...menu.sections[0], items: [{ ...carbonara, ...fields }] }] });

  it('describes a menu read from files', () => {
    expect(read({})).toBe(true);
    expect(MenuImportResult.safeParse({ menus: [], notes: [] }).success).toBe(false);
  });

  it('holds what a menu can hold', () => {
    const items = Array.from({ length: 501 }, () => carbonara);
    expect(read({ sections: [{ ...menu.sections[0], items }] })).toBe(false);
    expect(read({ sections: [] })).toBe(false);
  });

  it('refuses a dish whose choice is not on the menu', () => {
    expect(withDish({ choice_ids: [id(99)] })).toBe(false);
  });

  it('never says that the staff should be asked, or that a tag is confirmed', () => {
    expect(withDish({ tags: [{ code: 'egg', status: 'ask_staff' }] })).toBe(false);
    expect(withDish({ tags: [{ code: 'egg', status: 'contains', confirmed: true }] })).toBe(false);
  });
});

describe('an import', () => {
  it('starts with one to ten files of the kinds a menu comes in', () => {
    const file = { name: ' Menu.pdf ', type: 'pdf' };
    expect(MenuImportFiles.parse([file])).toEqual([{ name: 'Menu.pdf', type: 'pdf' }]);
    expect(MenuImportFiles.safeParse([]).success).toBe(false);
    expect(MenuImportFiles.safeParse(Array.from({ length: 11 }, () => file)).success).toBe(false);
    expect(MenuImportFiles.safeParse([{ name: 'menu.exe', type: 'exe' }]).success).toBe(false);
    expect(StartMenuImportResult.parse({ ok: false, error: 'busy' }).ok).toBe(false);
  });

  it('fails for a reason this version does not know as it fails for any other', () => {
    const progress = {
      id: id(1),
      restaurant_id: id(2),
      status: 'failed',
      error: 'something_new',
      file_names: ['Menu.pdf'],
      notes: [],
      waiting: false,
      can_retry: true,
      sections: [],
      menus: [],
    };
    expect(MenuImportProgress.parse(progress).error).toBe('unreadable');
    expect(MenuImportProgress.parse({ ...progress, error: null }).error).toBeNull();
  });

  it('is not needed to edit a menu: an older database does not name it', () => {
    const draft = DraftMenu.parse({
      id: id(1),
      restaurant_id: id(2),
      name: 'Dinner',
      live_menu_id: null,
      updated_at: '2026-12-20T09:00:00Z',
      sections: [
        {
          id: id(3),
          name: 'Pasta',
          description: null,
          availability_id: null,
          items: [
            {
              ...carbonara,
              live_item_id: null,
              photo_path: null,
              is_available: true,
              sold_out_until: null,
              needs_review: true,
              review_reasons: undefined,
              tags: [],
            },
          ],
        },
      ],
      choices: [],
    });
    expect(draft.import_id).toBeNull();
    expect(draft.sections[0]?.items[0]?.review_reasons).toEqual([]);
  });
});

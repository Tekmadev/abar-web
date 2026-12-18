import {
  ALLERGEN_CODES,
  DIET_CODES,
  TAG_CODES,
  TAG_STATUSES,
  tagKind,
} from '@tekmadev/abar-shared/constants';
import { dinerTags } from '@tekmadev/abar-shared/rules';
import type { MenuItem } from '@tekmadev/abar-shared/schemas';
import { describe, expect, it } from 'vitest';

import {
  ALLERGENS,
  DIETS,
  dishFacts,
  isFreeOf,
} from '../../../../supabase/functions/menu-chat/menu';

/**
 * The `menu-chat` Edge Function cannot import the shared package, so it has its own copy of the rules
 * that decide what a guest may be told about a dish. They must say the same as the menu does.
 */

const item = (tags: MenuItem['tags'], allergens_unconfirmed: boolean) =>
  ({ tags, allergens_unconfirmed }) as MenuItem;

/** What the menu shows, in the shape the chat uses. */
function shownOnMenu(dish: MenuItem) {
  const tags = dinerTags(dish);
  const codes = (kind: string, status?: string) =>
    tags.flatMap((tag) =>
      'code' in tag &&
      tag.kind === kind &&
      (status === undefined || ('status' in tag && tag.status === status))
        ? [tag.code]
        : [],
    );
  return {
    askStaff: tags.some((tag) => tag.kind === 'askStaff'),
    contains: codes('allergen', 'contains'),
    mayContain: codes('allergen', 'may_contain'),
    freeOf: codes('allergen', 'free_of'),
    diets: codes('diet'),
    other: codes('other'),
    askAbout: codes('askAbout'),
  };
}

describe('the menu chat and the menu agree', () => {
  it('on the tags there are', () => {
    expect([...ALLERGENS]).toEqual([...ALLERGEN_CODES]);
    expect([...DIETS]).toEqual([...DIET_CODES]);
  });

  it('on every tag in every status, confirmed or not', () => {
    for (const unconfirmed of [false, true]) {
      for (const code of TAG_CODES) {
        for (const status of TAG_STATUSES) {
          const dish = item([{ code, kind: tagKind(code), status }], unconfirmed);
          expect(dishFacts(dish), `${code} ${status} ${String(unconfirmed)}`).toEqual(
            shownOnMenu(dish),
          );
        }
      }
    }
  });

  it('and nothing unconfirmed is ever free of an allergen', () => {
    for (const code of ALLERGENS) {
      const tag = { code, kind: 'allergen' as const, status: 'free_of' as const };
      expect(isFreeOf(dishFacts(item([tag], false)), code)).toBe(true);
      expect(isFreeOf(dishFacts(item([tag], true)), code)).toBe(false);
      expect(isFreeOf(dishFacts(item([], false)), code)).toBe(false);
    }
  });
});

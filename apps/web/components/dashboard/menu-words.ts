import { MAX_MENUS, MAX_PRICE_CENTS, MAX_PRICE_DELTA_CENTS } from '@tekmadev/abar-shared/constants';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { ServingWindow } from '@tekmadev/abar-shared/schemas';

import type {
  ChoiceField,
  DietConflict,
  DishField,
  MenuProblem,
  OpenMenuActionResult,
} from '@/lib/dashboard/menu-flow';
import { DINER_LOCALE, formatMoney, timeOfDay } from '@/lib/restaurants/labels';

/** The words of the Menu pages that need more than a key. */

export function menuProblemText(problem: MenuProblem): string {
  switch (problem) {
    case 'unavailable':
      return tStaff('menuPage.errors.failed');
    case 'name_taken':
      return tStaff('menuPage.errors.nameTaken');
    default:
      return tStaff(`menuPage.errors.${problem}`);
  }
}

export const openMenuProblemText = (
  problem: MenuProblem | Extract<OpenMenuActionResult, { ok: false }>['error'],
): string =>
  problem === 'too_many'
    ? tStaff('menuPage.errors.tooManyMenus', { max: MAX_MENUS })
    : menuProblemText(problem);

const list = new Intl.ListFormat(DINER_LOCALE, { style: 'long', type: 'conjunction' });

export const dietConflictText = ({ diet, allergens }: DietConflict): string =>
  tStaff('menuPage.errors.diet', {
    diet: t(`tags.${diet}`),
    allergens: list.format(
      allergens.map((code) => t(`tags.${code}`).toLocaleLowerCase(DINER_LOCALE)),
    ),
  });

export function dishProblemText(problem: Exclude<DishField, 'diet'>, currency: string): string {
  return problem === 'price'
    ? tStaff('menuPage.errors.price', { amount: formatMoney(MAX_PRICE_CENTS, currency, true) })
    : tStaff(`menuPage.errors.${problem}`);
}

export function choiceProblemText(problem: ChoiceField, currency: string): string {
  return problem === 'extra'
    ? tStaff('menuPage.errors.extra', {
        amount: formatMoney(MAX_PRICE_DELTA_CENTS, currency, true),
      })
    : tStaff(`menuPage.errors.${problem}`);
}

const minutesOf = (time: string) => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/** "Lunch, 11 a.m. to 3 p.m." */
export const servedText = (window: ServingWindow): string =>
  tStaff('menuPage.editor.served', {
    name: window.name,
    start: timeOfDay(minutesOf(window.start_time)),
    end: timeOfDay(minutesOf(window.end_time)),
  });

/** "December 3", where the restaurant is. */
export const shortDate = (iso: string, timeZone: string): string =>
  new Intl.DateTimeFormat(DINER_LOCALE, { month: 'long', day: 'numeric', timeZone }).format(
    new Date(iso),
  );

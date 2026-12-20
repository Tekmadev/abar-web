import { MAX_PRICE_CENTS, MAX_PRICE_DELTA_CENTS } from '@tekmadev/abar-shared/constants';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import {
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_FILES,
  MAX_IMPORT_PAGES,
  MAX_IMPORTS_PER_DAY,
  MAX_MENUS,
} from '@tekmadev/abar-shared/menu-limits';
import type { DraftDish, MenuImportError, ServingWindow } from '@tekmadev/abar-shared/schemas';

import type { ImportFileProblem, ImportStartError } from '@/lib/dashboard/import-flow';
import {
  type ChoiceField,
  type DietConflict,
  dietConflicts,
  type DishField,
  type MenuProblem,
  type OpenMenuActionResult,
  reviewQuestions,
  typedDish,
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

/** What the owner is asked about a dish that was read from a file, naming the diet that cannot be. */
export function reviewQuestionTexts(dish: DraftDish): string[] {
  const conflicts = dietConflicts(typedDish(dish, '').tags);
  return reviewQuestions(dish).flatMap((question) =>
    question === 'tags' && conflicts.length > 0
      ? conflicts.map(dietConflictText)
      : [tStaff(`menuPage.editor.review.reasons.${question}`)],
  );
}

export function choiceProblemText(problem: ChoiceField, currency: string): string {
  return problem === 'extra'
    ? tStaff('menuPage.errors.extra', {
        amount: formatMoney(MAX_PRICE_DELTA_CENTS, currency, true),
      })
    : tStaff(`menuPage.errors.${problem}`);
}

/** What is wrong with a file an owner added; null when there are too many. */
export function importFileProblemText(
  file: { name: string; problem: ImportFileProblem } | null,
): string {
  if (file === null) return tStaff('menuImport.files.tooMany', { max: MAX_IMPORT_FILES });
  const { name, problem } = file;
  return problem === 'large'
    ? tStaff('menuImport.files.large', { name, max: MAX_IMPORT_FILE_BYTES / (1024 * 1024) })
    : tStaff(`menuImport.files.${problem}`, { name });
}

/** Why an import did not start. */
export function importStartProblemText(error: ImportStartError): string {
  switch (error) {
    case 'daily_limit':
      return tStaff('menuImport.start.daily_limit', { max: MAX_IMPORTS_PER_DAY });
    case 'too_many':
      return tStaff('menuImport.start.too_many', { max: MAX_MENUS });
    case 'busy':
    case 'signed_out':
      return tStaff(`menuImport.start.${error}`);
    case 'invalid':
    case 'unavailable':
      return tStaff('menuImport.start.failed');
  }
}

/** Why an import ended without a menu. */
export const importErrorText = (error: MenuImportError): string =>
  error === 'too_long'
    ? tStaff('menuImport.failed.too_long', { max: MAX_IMPORT_PAGES })
    : tStaff(`menuImport.failed.${error}`);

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

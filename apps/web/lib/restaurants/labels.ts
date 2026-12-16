import { t, tPlural } from '@tekmadev/abar-shared/copy';
import {
  type CartIssue,
  type DinerTag,
  type ItemSelection,
  type ItemState,
  localMoment,
  type MediaSize,
  openingStatus,
  type PriceLabel,
  restaurantMediaUrl,
  weekdayName,
} from '@tekmadev/abar-shared/rules';
import type { MenuItem, MenuModifierGroup, RestaurantProfile } from '@tekmadev/abar-shared/schemas';

import { publicEnv } from '@/lib/env/public';

/**
 * The words and pictures of a restaurant's page on the web, as the app shows them: tag labels,
 * prices, item states, opening hours and photo URLs. What to show is decided by the shared
 * rules (`@tekmadev/abar-shared/rules`, menu.ts); this file only puts it into words.
 */

/**
 * Prices and times are written the Canadian way on the server and in the browser alike, so
 * the page the server sends is the page the browser shows.
 */
export const DINER_LOCALE = 'en-CA';

export type TagVariant = 'neutral' | 'diet' | 'deal' | 'ask';

export interface TagLabel {
  readonly label: string;
  readonly variant: TagVariant;
}

/** A diner tag's label and look. Warnings are neutral, claims green, unknowns "Ask staff". */
export function tagLabel(tag: DinerTag): TagLabel {
  switch (tag.kind) {
    case 'askStaff':
      return { label: t('safety.askStaff'), variant: 'ask' };
    case 'askAbout':
      return { label: t('tagStatus.ask_staff', { tag: t(`tags.${tag.code}`) }), variant: 'ask' };
    case 'allergen':
      return {
        label: t(`tagStatus.${tag.status}`, { tag: t(`tags.${tag.code}`) }),
        variant: tag.status === 'free_of' ? 'diet' : 'neutral',
      };
    case 'diet':
      return { label: t(`tags.${tag.code}`), variant: 'diet' };
    case 'other':
      return { label: t(`tags.${tag.code}`), variant: 'neutral' };
  }
}

/** Whether any tag is about allergens or diets, so the allergen notice must show. */
export function hasAllergenInfo(tags: readonly DinerTag[]): boolean {
  return tags.some((tag) => tag.kind !== 'other');
}

const moneyFormatters = new Map<string, Intl.NumberFormat>();

/**
 * `cents` in `currency`: "$20.00", or "$16" with `whole` (menu rows drop ".00"). Prices come
 * from the server; the page only shows them.
 */
export function formatMoney(cents: number, currency: string, whole = false): string {
  const fractionDigits = whole && cents % 100 === 0 ? 0 : 2;
  const key = `${currency}|${String(fractionDigits)}`;
  let formatter = moneyFormatters.get(key);
  if (formatter === undefined) {
    // "$" for the restaurant's own currency, as on its paper menu.
    formatter = new Intl.NumberFormat(DINER_LOCALE, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: 2,
    });
    moneyFormatters.set(key, formatter);
  }
  return formatter.format(cents / 100);
}

/** "$16", "From $16", or nothing when the kitchen has not set a price. */
export function priceText(price: PriceLabel, currency: string): string {
  switch (price.kind) {
    case 'fixed':
      return formatMoney(price.cents, currency, true);
    case 'from':
      return t('app.restaurant.priceFrom', { price: formatMoney(price.cents, currency, true) });
    case 'none':
      return '';
  }
}

/** Why an item cannot be added right now, or null when it can. */
export function stateText(state: ItemState): string | null {
  switch (state) {
    case 'available':
      return null;
    case 'soldOut':
      return t('app.restaurant.soldOut');
    case 'notServedNow':
      return t('app.restaurant.notServedNow');
    case 'unavailable':
    case 'noPrice':
      return t('app.restaurant.unavailable');
  }
}

/** The item's badge shown above its name ("Popular"), if it has one. Spice levels are tags. */
export function highlightText(item: MenuItem): string | undefined {
  const badge = item.badges.find(
    (candidate) => candidate === 'popular' || candidate === 'chef_pick' || candidate === 'new',
  );
  return badge === undefined ? undefined : t(`badges.${badge}`);
}

/** The spice level badge, shown with the tags ("Spicy"). */
export function spiceText(item: MenuItem): string | undefined {
  const badge = item.badges.find((candidate) => candidate.startsWith('spicy_level_'));
  return badge === undefined ? undefined : t(`badges.${badge}`);
}

/** A logo or photo URL from the `restaurant-media` bucket, or null for the no-photo tile. */
export function mediaUrl(path: string | null | undefined, size: MediaSize): string | null {
  const base = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  return base === undefined ? null : restaurantMediaUrl(base, path, size);
}

/**
 * "10 p.m.", "11:30 a.m.", "12 p.m.": a time of day, in minutes after midnight, in the copy's
 * words. Not `Intl`: browsers ship different data for Canadian English (Safari writes "10 PM",
 * the server "10 p.m."), and a page whose words differ in the browser from the server's is
 * redrawn after it loads, which drops what the diner typed or focused.
 */
export function timeOfDay(minutes: number): string {
  const hours = Math.floor(minutes / 60) % 24;
  const rest = minutes % 60;
  const hour = String(hours % 12 === 0 ? 12 : hours % 12);
  const time = rest === 0 ? hour : `${hour}:${String(rest).padStart(2, '0')}`;
  return t(hours < 12 ? 'timeOfDay.am' : 'timeOfDay.pm', { time });
}

/** "Open until 10 p.m.", "Closed now · Opens Tuesday at 11 a.m.", or null without hours. */
export function openingLine(profile: RestaurantProfile, now: Date): string | null {
  const status = openingStatus(profile.hours, localMoment(now, profile.timezone));
  switch (status.kind) {
    case 'open':
      return t('app.restaurant.openUntil', { time: timeOfDay(status.closes) });
    case 'opensToday':
      return `${t('app.restaurant.closedNow')} · ${t('app.restaurant.opensAt', {
        time: timeOfDay(status.opens),
      })}`;
    case 'opensOn':
      return `${t('app.restaurant.closedNow')} · ${t('app.restaurant.opensOn', {
        day: weekdayName(status.day, DINER_LOCALE),
        time: timeOfDay(status.opens),
      })}`;
    case 'alwaysOpen':
    case 'noHours':
      return null;
  }
}

/** "Italian · Open until 10 p.m. · Dine-in": the line under the restaurant's name. */
export function restaurantSubtitle(profile: RestaurantProfile, now: Date): string {
  return [
    profile.cuisine,
    openingLine(profile, now),
    profile.ordering_mode === 'loyalty_only' ? null : t('app.restaurant.dineIn'),
  ]
    .filter((part): part is string => part !== null && part !== '')
    .join(' · ');
}

/** "Served 11:30 a.m. to 3 p.m." for a section served only part of the day. */
export function servedBetween(start: string, end: string): string {
  return t('app.restaurant.servedBetween', {
    start: timeOfDay(minutesOf(start)),
    end: timeOfDay(minutesOf(end)),
  });
}

function minutesOf(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** "Choose 1", "Choose up to 3", "Choose 1 to 3", with "2 free choices" when the group has some. */
export function groupHint(group: MenuModifierGroup): string | undefined {
  const { min_select: min, max_select: max } = group;
  let rule: string | undefined;
  if (max === 1) rule = t('app.item.chooseOne');
  else if (max !== null && min > 0 && min < max) rule = t('app.item.chooseRange', { min, max });
  else if (max !== null) rule = tPlural('app.item.chooseUpTo', max);
  else if (min > 0) rule = tPlural('app.item.chooseAtLeast', min);
  const free =
    group.free_quantity > 0 ? tPlural('app.item.includedFree', group.free_quantity) : undefined;
  const parts = [rule, free].filter((part): part is string => part !== undefined);
  return parts.length === 0 ? undefined : parts.join(' · ');
}

/** "+ $2" for an option that costs extra, "-$1" for one that takes off, nothing when free. */
export function optionPrice(cents: number, currency: string): string | undefined {
  if (cents === 0) return undefined;
  const money = formatMoney(cents, currency);
  return cents > 0 ? t('app.item.optionPrice', { price: money }) : money;
}

/** The price before the picks are complete: the size (or base price) and the options. */
export function estimateCents(item: MenuItem, selection: ItemSelection): number {
  const variant = item.variants.find((candidate) => candidate.id === selection.variantId);
  const base = variant?.price_cents ?? item.base_price_cents ?? 0;
  const options = item.modifier_groups
    .flatMap((group) => group.options)
    .filter((option) => selection.optionIds.includes(option.id))
    .reduce((sum, option) => sum + option.price_delta_cents, 0);
  return Math.max(0, base + options) * selection.quantity;
}

/** A cart issue without its line number: one dish's own problems. */
export type DishIssue = CartIssue extends infer Issue
  ? Issue extends CartIssue
    ? Omit<Issue, 'line'>
    : never
  : never;

/** What is wrong with the picks, in the shared cart words. */
export function issueText(issue: DishIssue): string {
  switch (issue.code) {
    case 'too_few_options':
      return tPlural('cartIssue.too_few_options', issue.min);
    case 'too_many_options':
      return tPlural('cartIssue.too_many_options', issue.max);
    case 'not_available_now':
      return t('cartIssue.not_available_now', { section: issue.section });
    default:
      return t(`cartIssue.${issue.code}`);
  }
}

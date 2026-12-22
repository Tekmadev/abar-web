import { DINER_LOCALE } from '@/lib/restaurants/labels';

const format = new Intl.NumberFormat(DINER_LOCALE);

/** A count as people write it: "1,245". */
export function countText(count: number): string {
  return format.format(count);
}

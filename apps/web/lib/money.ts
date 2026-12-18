import { DINER_LOCALE } from '@/lib/restaurants/labels';

/**
 * An amount as it is typed ("64.95"), kept as text while it is: digits, one decimal mark and two
 * decimals. A comma is a decimal mark too; "$", spaces and anything else are left out.
 */
export function cleanMoney(typed: string): string {
  const [whole = '', ...rest] = typed
    .replace(/,/g, '.')
    .replace(/[^\d.]/g, '')
    .split('.');
  const units = whole.replace(/^0+(?=\d)/, '');
  return rest.length === 0 ? units : `${units}.${rest.join('').slice(0, 2)}`;
}

/** A typed amount in cents, or null while there is none. */
export function moneyCents(typed: string): number | null {
  if (!/\d/.test(typed)) return null;
  const [whole = '', decimals = ''] = typed.split('.');
  return Number(whole === '' ? 0 : whole) * 100 + Number(decimals.padEnd(2, '0'));
}

/** "$" for Canadian dollars, as on a restaurant's own menu. */
export function currencySymbol(currency: string): string {
  return (
    new Intl.NumberFormat(DINER_LOCALE, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((part) => part.type === 'currency')?.value ?? currency
  );
}

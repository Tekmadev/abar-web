/**
 * Prices as a menu prints them, in cents. Claude copies what is printed and this works it out, so
 * that a price is never a number Claude made up, and one that does not read is the owner's to check.
 */

/** "14", "14.5", "14,50", "1,250", "1 250,00": digits with what people write between them. */
const NUMBER = /\d+(?:[.,' \u00a0\u202f]\d+)*/g;
/** Only cents: ".95". Dots that lead to a price ("Soup ....14") are not a decimal point. */
const ONLY_CENTS = /(?<![\d.,])[.,](?=\d{2}(?!\d))/g;
const MAX_CENTS = 10_000_000;

/** One printed number in cents, or null when it can be read in more than one way. */
function centsIn(printed: string): number | null {
  const digits = printed.replace(/[' \u00a0\u202f]/g, '');
  const cut = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
  const after = cut === -1 ? '' : digits.slice(cut + 1);
  const decimals = after.length === 1 || after.length === 2;
  const whole = (decimals ? digits.slice(0, cut) : digits).split(/[.,]/);
  // What is left of the decimals is groups of three: "1,250" but not "12,5000".
  if (whole.slice(1).some((group) => group.length !== 3)) return null;
  const cents = Number(whole.join('')) * 100 + (decimals ? Number(after.padEnd(2, '0')) : 0);
  return cents <= MAX_CENTS ? cents : null;
}

/** A price in cents. Null when none is printed, it says "market price", or it prints two. */
export function printedPrice(text: string): number | null {
  const numbers = text.replace(ONLY_CENTS, '0.').match(NUMBER) ?? [];
  const [first] = numbers;
  if (first === undefined || numbers.length > 1) return null;
  return centsIn(first);
}

/** What an option adds: "+2.50", "-1", "free", or nothing printed. Null when it does not read. */
export function printedExtra(text: string): number | null {
  if (!/\d/.test(text)) return 0;
  const cents = printedPrice(text);
  if (cents === null) return null;
  return /[-\u2212\u2013]\s*[^\d\s]{0,3}\s*\d/.test(text) ? -cents : cents;
}

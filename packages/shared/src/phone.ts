/**
 * Canadian and US (NANP) phone numbers, as typed by a diner after the fixed +1 prefix.
 * Shared so the web and the app format as you type and build E.164 the same way.
 * Display formatting only: the server validates and normalises numbers (W4, Twilio Verify).
 */

export const NANP_DIGITS = 10;

/** Keeps digits only, drops a leading country code 1, and caps at 10 digits. */
export function nanpDigits(input: string): string {
  let digits = input.replace(/\D/g, '');
  if (digits.length > NANP_DIGITS && digits.startsWith('1')) digits = digits.slice(1);
  return digits.slice(0, NANP_DIGITS);
}

/** `4165550182` -> `(416) 555-0182`, formatting partial input as it is typed. */
export function formatNanp(input: string): string {
  const digits = nanpDigits(input);
  const area = digits.slice(0, 3);
  const exchange = digits.slice(3, 6);
  const line = digits.slice(6);
  if (digits.length === 0) return '';
  if (digits.length < 4) return `(${area}`;
  if (digits.length < 7) return `(${area}) ${exchange}`;
  return `(${area}) ${exchange}-${line}`;
}

/** Ten digits with a valid area code and exchange (both start with 2 to 9). */
export function isCompleteNanp(input: string): boolean {
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(nanpDigits(input));
}

/** E.164 form for the server, or `undefined` when the number is incomplete. */
export function toE164(input: string): string | undefined {
  return isCompleteNanp(input) ? `+1${nanpDigits(input)}` : undefined;
}

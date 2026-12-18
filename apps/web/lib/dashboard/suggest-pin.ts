import { STAFF_PIN_MIN_LENGTH } from '@tekmadev/abar-shared/constants';
import { isEasyPin } from '@tekmadev/abar-shared/rules';

/** Four random digits, for "Pick one for me": at least three different ones, none easy to guess. */
export function suggestPin(): string {
  const digits = new Uint32Array(STAFF_PIN_MIN_LENGTH);
  for (;;) {
    crypto.getRandomValues(digits);
    const pin = Array.from(digits, (value) => String(value % 10)).join('');
    if (new Set(pin).size > 2 && !isEasyPin(pin)) return pin;
  }
}

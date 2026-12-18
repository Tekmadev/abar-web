import { STAFF_PIN_MAX_LENGTH, STAFF_PIN_MIN_LENGTH } from '../constants';

const PIN_PATTERN = new RegExp(
  `^[0-9]{${String(STAFF_PIN_MIN_LENGTH)},${String(STAFF_PIN_MAX_LENGTH)}}$`,
);

/** Whether `value` could be a staff member's PIN: 4 to 6 digits (`private.is_staff_pin`). */
export function isStaffPin(value: string): boolean {
  return PIN_PATTERN.test(value);
}

/**
 * Whether a PIN is one people try first: one digit repeated (`0000`), or digits counting up or
 * down (`1234`, `9876`). The database refuses them too (`private.is_easy_pin`).
 */
export function isEasyPin(pin: string): boolean {
  return /^(\d)\1*$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin);
}

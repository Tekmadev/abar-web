import { describe, expect, it } from 'vitest';

import { isEasyPin, isStaffPin } from './pins';

describe('isStaffPin', () => {
  it('takes 4 to 6 digits', () => {
    for (const pin of ['4827', '48271', '482713', '0000']) expect(isStaffPin(pin), pin).toBe(true);
  });

  it('refuses anything else', () => {
    for (const pin of ['', '482', '4827139', '48a7', ' 4827', '4827\n', '４８２７']) {
      expect(isStaffPin(pin), JSON.stringify(pin)).toBe(false);
    }
  });
});

describe('isEasyPin', () => {
  // The same lists as supabase/tests/database/190_staff_redeem.test.sql.
  it('finds one digit repeated and straight runs', () => {
    for (const pin of ['0000', '777777', '1234', '456789', '9876', '3210']) {
      expect(isEasyPin(pin), pin).toBe(true);
    }
  });

  it('leaves the rest alone', () => {
    for (const pin of ['1235', '2580', '1221', '0987', '4827']) {
      expect(isEasyPin(pin), pin).toBe(false);
    }
  });
});

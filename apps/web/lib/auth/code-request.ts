import { PhoneCodeRequestInput } from '@tekmadev/abar-shared/schemas';
import { z } from 'zod';

/**
 * What the two sign-in forms send to have a code texted: the number, and what the page got from
 * the check against robots. Its value is checked by lib/auth/robot-check.ts, not here: a token
 * that is missing or odd is that check failing, not a wrong number.
 */
export const CodeRequestInput = PhoneCodeRequestInput.extend({
  robotToken: z.string().optional(),
});

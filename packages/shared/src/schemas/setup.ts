import { z } from 'zod';

import { MAX_RESTAURANT_NAME_LENGTH } from '../constants';
import { TimeZoneName, Uuid } from './common';
import { ManagedRestaurant } from './orders-screen';

/** A restaurant's name as its owner types it, with the spaces tidied as the database does. */
export const RestaurantName = z
  .string()
  .transform((name) => name.replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1).max(MAX_RESTAURANT_NAME_LENGTH));

/** The arguments of `create_restaurant()`. */
export const CreateRestaurantInput = z.strictObject({
  /** Made once when the form opens and kept for retries, so one form makes one restaurant. */
  requestId: Uuid,
  name: RestaurantName,
  timezone: TimeZoneName,
});
export type CreateRestaurantInput = z.infer<typeof CreateRestaurantInput>;

/** Why `create_restaurant()` made none. */
export const CREATE_RESTAURANT_ERRORS = ['too_many_drafts'] as const;
export type CreateRestaurantError = (typeof CREATE_RESTAURANT_ERRORS)[number];

/** `create_restaurant()`'s answer. */
export const CreateRestaurantResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), restaurant: ManagedRestaurant }),
  z.object({ ok: z.literal(false), error: z.enum(CREATE_RESTAURANT_ERRORS) }),
]);
export type CreateRestaurantResult = z.infer<typeof CreateRestaurantResult>;

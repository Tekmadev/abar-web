import { z } from 'zod';

import {
  CANADIAN_REGIONS,
  MAX_ADDRESS_LENGTH,
  MAX_CITY_LENGTH,
  MAX_CUISINE_LENGTH,
  MAX_RESTAURANT_NAME_LENGTH,
} from '../constants';
import { E164Phone, HttpsUrl, TimeZoneName, Uuid } from './common';
import { ManagedRestaurant } from './orders-screen';
import { OpeningHours, ReadPageTheme, RestaurantTheme } from './restaurant';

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

/** "M5V 0A1", the way Canada Post writes it. */
export const CanadianPostalCode = z
  .string()
  .regex(/^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] \d[ABCEGHJ-NPRSTV-Z]\d$/);

const optionalText = (max: number) => z.string().trim().min(1).max(max).nullable();

/**
 * The first step of setup (C1): a restaurant's details, in the words of the `restaurants` columns
 * its owner may change. Only the name and time zone are needed to save and come back later.
 */
export const RestaurantBasics = z.strictObject({
  name: RestaurantName,
  cuisine: optionalText(MAX_CUISINE_LENGTH),
  phone: E164Phone.nullable(),
  address_line1: optionalText(MAX_ADDRESS_LENGTH),
  city: optionalText(MAX_CITY_LENGTH),
  region: z.enum(CANADIAN_REGIONS).nullable(),
  postal_code: CanadianPostalCode.nullable(),
  timezone: TimeZoneName,
  hours: OpeningHours,
  google_review_url: HttpsUrl.nullable(),
});
export type RestaurantBasics = z.infer<typeof RestaurantBasics>;

/**
 * A restaurant as its setup pages read it, by the member signed in. What an earlier hand wrote
 * (Abar's, a build session's) may be outside what the form takes, so it is read loosely.
 */
export const RestaurantSetup = z.object({
  id: Uuid,
  name: z.string(),
  cuisine: z.string().nullable(),
  phone: z.string().nullable(),
  address_line1: z.string().nullable(),
  city: z.string().nullable(),
  region: z.string().nullable(),
  postal_code: z.string().nullable(),
  timezone: z.string(),
  hours: OpeningHours.catch([]),
  google_review_url: z.string().nullable(),
  logo_path: z.string().nullable(),
  theme: RestaurantTheme.nullable().catch(null),
  page_theme: ReadPageTheme,
});
export type RestaurantSetup = z.infer<typeof RestaurantSetup>;

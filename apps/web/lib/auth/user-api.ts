import 'server-only';

import { LEGAL_VERSIONS } from '@tekmadev/abar-shared/legal';
import {
  AccountDeletion,
  type ClaimOrderPerksInput,
  ClaimOrderPerksResult,
  DeleteAccountResult,
  MergeTicketToken,
  MyReward,
  OrderPerks,
  PlacedOrder,
  type PlaceOrderInput,
  PlaceOrderResult,
  RedeemMergeTicketResult,
  type SignUpDetailsInput,
} from '@tekmadev/abar-shared/schemas';
import { z } from 'zod';

import { publicEnv } from '@/lib/env/public';

/**
 * The diner's own data, read and written as the signed-in diner: PostgREST with the publishable
 * key and the diner's access token, so Postgres applies the same checks as for the app (row
 * level security and the functions' own rules). Answers are checked against the shared schemas
 * here, on the server.
 */

/**
 * Why a call failed: the session is not accepted, an argument was refused, something with that name
 * is there already, or anything else.
 */
export type UserApiFailure = 'signed_out' | 'refused' | 'taken' | 'unavailable';

export class UserApiError extends Error {
  constructor(
    readonly failure: UserApiFailure,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'UserApiError';
  }
}

export const USER_API_TIMEOUT_MS = 8000;

/** A PostgREST call as the session's owner; failures throw a `UserApiError`. */
export async function request(
  path: string,
  accessToken: string,
  init: {
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    /** PostgREST's `Prefer` header, such as `return=representation`. */
    prefer?: string;
  },
): Promise<unknown> {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const key = publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (url === undefined || key === undefined) {
    throw new UserApiError('unavailable', 'Supabase is not configured for this build.');
  }
  let response: Response;
  try {
    response = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/${path}`, {
      method: init.method,
      headers: {
        apikey: key,
        authorization: `Bearer ${accessToken}`,
        accept: 'application/json',
        ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(init.prefer === undefined ? {} : { prefer: init.prefer }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
      signal: AbortSignal.timeout(USER_API_TIMEOUT_MS),
    });
  } catch (error) {
    throw new UserApiError('unavailable', `${path} could not be reached.`, { cause: error });
  }
  if (!response.ok) {
    let code = '';
    try {
      const body: unknown = await response.json();
      if (typeof body === 'object' && body !== null && 'code' in body) {
        code = String(body.code);
      }
    } catch {
      // No JSON body: the status decides.
    }
    // 42501: not allowed (no confirmed phone, an anonymous session); PGRST30x: the token.
    const failure: UserApiFailure =
      response.status === 401 || code === '42501' || code.startsWith('PGRST30')
        ? 'signed_out'
        : code === '22023'
          ? 'refused'
          : code === '23505'
            ? 'taken'
            : 'unavailable';
    throw new UserApiError(failure, `${path} answered ${String(response.status)} ${code}.`);
  }
  // A function that returns nothing answers 204, with no body.
  if (response.status === 204) return null;
  try {
    return await response.json();
  } catch (error) {
    throw new UserApiError('unavailable', `${path} did not answer with JSON.`, { cause: error });
  }
}

/** Checks an answer against its shared schema; a mismatch is `unavailable`. */
export function parse<T extends z.ZodType>(schema: T, value: unknown, name: string): z.infer<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new UserApiError('unavailable', `${name} did not match the shared schema.`, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

const ProfileRow = z.object({
  first_name: z.string(),
  email: z.string().nullable(),
  birthday_month: z.int().nullable(),
  birthday_day: z.int().nullable(),
});

/** What sign-up already knows about the diner, to fill in its last step. */
export interface MyProfile {
  firstName: string;
  email: string | null;
  birthday: { month: number; day: number } | null;
  /** Accepted the terms: `claim_welcome` will not ask for sign-up. */
  signedUp: boolean;
}

/** The diner's profile, or null before they have one (a new account, or Google alone). */
export async function getMyProfile(accessToken: string): Promise<MyProfile | null> {
  const [guests, acceptances] = await Promise.all([
    request('guests?select=first_name,email,birthday_month,birthday_day&limit=1', accessToken, {
      method: 'GET',
    }),
    request('legal_acceptances?select=id&limit=1', accessToken, { method: 'GET' }),
  ]);
  const rows = parse(z.array(ProfileRow).max(1), guests, 'guests');
  const row = rows[0];
  if (row === undefined) return null;
  const accepted = parse(z.array(z.unknown()), acceptances, 'legal_acceptances').length > 0;
  return {
    firstName: row.first_name,
    email: row.email,
    birthday:
      row.birthday_month === null || row.birthday_day === null
        ? null
        : { month: row.birthday_month, day: row.birthday_day },
    signedUp: accepted,
  };
}

/** Saves the last step of sign-up and records the accepted terms and privacy notice. */
export async function completeSignUp(
  accessToken: string,
  details: SignUpDetailsInput,
): Promise<void> {
  await request('rpc/complete_sign_up', accessToken, {
    method: 'POST',
    body: {
      p_first_name: details.firstName,
      p_email: details.email,
      p_terms_version: LEGAL_VERSIONS.terms,
      p_privacy_version: LEGAL_VERSIONS.privacy,
      p_source: 'web_sign_up',
      p_birthday_month: details.birthday?.month ?? null,
      p_birthday_day: details.birthday?.day ?? null,
    },
  });
}

/**
 * Adds an email to the diner's account, once they have signed up (`save_my_email` in
 * docs/DATA_MODEL.md). One the database does not take is `refused`; an account with a confirmed
 * email keeps that one.
 */
export async function saveMyEmail(accessToken: string, email: string): Promise<void> {
  await request('rpc/save_my_email', accessToken, { method: 'POST', body: { p_email: email } });
}

/** Every reward of the diner's, active ones first. */
export async function getMyRewards(accessToken: string): Promise<MyReward[]> {
  const answer = await request('rpc/get_my_rewards', accessToken, { method: 'POST', body: {} });
  return parse(z.array(MyReward), answer, 'get_my_rewards');
}

/**
 * A single-use token, valid for 10 minutes, that lets the account the diner signs in to next take
 * over this one: an account that signed in only with Google (or an anonymous session). See
 * `create_merge_ticket` in docs/DATA_MODEL.md; any other account is refused (`signed_out`).
 */
export async function createMergeTicket(accessToken: string): Promise<string> {
  const answer = await request('rpc/create_merge_ticket', accessToken, {
    method: 'POST',
    body: {},
  });
  return parse(MergeTicketToken, answer, 'create_merge_ticket');
}

/**
 * Redeems a merge ticket as the account the diner just signed in to: it takes over the ticket's
 * orders, push tokens and menu chats, and the ticket's Google sign-in when that account had only
 * Google (`google_linked`).
 */
export async function redeemMergeTicket(
  accessToken: string,
  token: string,
): Promise<RedeemMergeTicketResult> {
  const answer = await request('rpc/redeem_merge_ticket', accessToken, {
    method: 'POST',
    body: { p_token: token },
  });
  return parse(RedeemMergeTicketResult, answer, 'redeem_merge_ticket');
}

/**
 * Places an order as the diner (an anonymous session too): the database prices it from the
 * published menu and answers with the order, or with every problem found (`place_order` in
 * docs/DATA_MODEL.md). A malformed order is `refused`.
 */
export async function placeOrder(
  accessToken: string,
  order: PlaceOrderInput,
): Promise<PlaceOrderResult> {
  const answer = await request('rpc/place_order', accessToken, {
    method: 'POST',
    body: { p_order: order },
  });
  return parse(PlaceOrderResult, answer, 'place_order');
}

/**
 * The diner opened this restaurant's menu: it becomes their most recent restaurant, which the
 * app's Scan tab lists (`record_restaurant_open`, anonymous sessions too). Opening is not joining.
 * A slug the database does not know, or a restaurant diners cannot see, changes nothing.
 */
export async function recordRestaurantOpen(accessToken: string, slug: string): Promise<void> {
  await request('rpc/record_restaurant_open', accessToken, {
    method: 'POST',
    body: { p_slug: slug },
  });
}

/** One of the diner's own orders with its lines, or null when it is not theirs or not found. */
export async function getMyOrder(
  accessToken: string,
  orderId: string,
): Promise<PlacedOrder | null> {
  const answer = await request('rpc/get_my_order', accessToken, {
    method: 'POST',
    body: { p_order_id: orderId },
  });
  return parse(PlacedOrder.nullable(), answer, 'get_my_order');
}

/** What an order of the diner's gives them, or null when there is nothing to say about it. */
export async function getMyOrderPerks(
  accessToken: string,
  orderId: string,
): Promise<OrderPerks | null> {
  const answer = await request('rpc/get_my_order_perks', accessToken, {
    method: 'POST',
    body: { p_order_id: orderId },
  });
  return parse(OrderPerks.nullable(), answer, 'get_my_order_perks');
}

/**
 * Makes an order placed before signing up the diner's, and gives what it earns: the welcome gift
 * and the points (`claim_order_perks` in docs/DATA_MODEL.md). The same order again answers the
 * same and gives nothing more.
 */
export async function claimOrderPerks(
  accessToken: string,
  { orderId, promoConsent, qrCode }: ClaimOrderPerksInput,
  promoVersions: readonly string[],
): Promise<ClaimOrderPerksResult> {
  const answer = await request('rpc/claim_order_perks', accessToken, {
    method: 'POST',
    body: {
      p_order_id: orderId,
      p_source: 'web_claim',
      p_promo_wording_versions: promoConsent ? promoVersions : [],
      p_qr_code: qrCode,
    },
  });
  return parse(ClaimOrderPerksResult, answer, 'claim_order_perks');
}

/** What deleting the diner's account would take, and what is in the way (`get_account_deletion`). */
export async function getAccountDeletion(accessToken: string): Promise<AccountDeletion> {
  const answer = await request('rpc/get_account_deletion', accessToken, {
    method: 'POST',
    body: {},
  });
  return parse(AccountDeletion, answer, 'get_account_deletion');
}

/**
 * Deletes the account the token belongs to, for good, or says why not (`delete_my_account` in
 * docs/DATA_MODEL.md, "Deleting an account"). The token is worth nothing afterwards.
 */
export async function deleteMyAccount(accessToken: string): Promise<DeleteAccountResult> {
  const answer = await request('rpc/delete_my_account', accessToken, { method: 'POST', body: {} });
  return parse(DeleteAccountResult, answer, 'delete_my_account');
}

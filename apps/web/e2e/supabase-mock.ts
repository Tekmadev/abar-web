/**
 * A stand-in for Supabase's REST API, for end-to-end tests, Lighthouse and local work on the
 * diner pages without a database. It answers the three public functions a restaurant's page
 * uses with the seed's own answers (packages/shared/src/schemas/fixtures/seed-public-api.json,
 * fictional restaurants), plus a few made-up cases the seed does not have.
 *
 * It also stands in for the parts of Supabase Auth and the diner's own data that the welcome
 * gift uses (W4): texting a code (always MOCK.smsCode, nothing is sent), checking it, sessions,
 * the profile reads, `complete_sign_up`, `save_my_email` and `get_my_rewards`. The gift comes with
 * a first order, whose points are the guest's too (perks-mock.ts: `get_my_order_perks`,
 * `claim_order_perks`). It keeps what diners do in memory until it stops, with the database's rule
 * of one welcome gift per phone number per restaurant. Tests use fictional 555-01xx numbers.
 *
 * And Google, played by the stand-in itself: its authorize page signs in at once as the Google
 * account named in its `MOCK.googleCookie` cookie (the test sets it, as a diner picks an account
 * at Google), then the PKCE exchange, adding a number to that account, and the merge tickets
 * that connect Google to the account a number already has (`create_merge_ticket`,
 * `redeem_merge_ticket`).
 *
 * And ordering (W6a): anonymous sessions (`POST /auth/v1/signup`), `place_order`, priced with the
 * shared rules as the database prices them (opening hours are not checked), and `get_my_order`.
 * Bella Casa has tables 12 and 14, so another typed number is refused; the other restaurants have
 * none. A test moves an order along as the kitchen would with `POST /mock/orders/<id>` and
 * `{ "status": "preparing" }` (with the key), and orders follow an anonymous diner who signs in.
 *
 * And the restaurant's Orders screen (W6b): each of `MOCK.ownerPhones` runs Bella Casa (owner) and
 * Harbour (manager), so signing in with one lists them (`get_managed_restaurants`); pairing a screen
 * (`start_device_pairing`, `complete_device_pairing`), the board (`get_orders_board`), moving an
 * order (`set_order_status`, with the database's steps) and signing a screen out
 * (`leave_orders_screen`). Realtime (realtime-mock.ts) lets a screen join its restaurant's
 * private topic, and every order placed or moved is broadcast there, as the database's trigger
 * does. `POST /mock/realtime/drop` closes every Realtime socket, as a dropped connection does.
 *
 * And staff redeem and the owner's Staff page (W7, redeem-mock.ts): `MOCK_STAFF` may redeem at
 * Bella Casa; the codes are the welcome gifts of diners' orders and the rewards a test makes with
 * `POST /mock/rewards` (`"starts_in_hours"`: for the next visit). A redeemed reward shows as redeemed to its diner. `POST /mock/screens`
 * (`{ "slug", "label" }`) gives the session of a new Orders screen and `POST /mock/sessions`
 * (`{ "phone" }`) that of someone signed in, so each test has its own (all with the key).
 * `POST /mock/guests` (`{ "first_name", "points", "order_cents", "table_order_cents", "visits" }`)
 * makes a guest with an account code, which staff scan to give them points for a bill.
 *
 * And groups on the Orders screen (W6c-2, group-mock.ts): `POST /mock/groups` (`{ "table" }`) makes
 * a table of three at Bella Casa with one round, whose bill staff tick off and close.
 *
 * And the menu chat (W5b, chat-mock.ts): the real Edge Function, with Claude played by a few words.
 *
 * And deleting an account (deletion-mock.ts: `get_account_deletion`, `delete_my_account`).
 *
 * And the restaurants a signed-in diner opened (`record_restaurant_open`), which a test reads with
 * `GET /mock/recent-restaurants?phone=<E.164>` (with the key), newest first.
 *
 * And setting up a restaurant (W2, setup-mock.ts): `create_restaurant`, the owner's own row of
 * `restaurants`, and logos in storage.
 *
 * And editing a menu and publishing it (W3, menu-editor-mock.ts), for the restaurants a test made:
 * `POST /mock/menus` (`{ "phone", "restaurant" }`) makes one with a live menu, or with none when
 * `"live": false`; the dishes named in `"review"` are still to be checked, and `"open": true` lets
 * guests in. `"test": true` makes it a test restaurant, which is closed today, and `"check"` names
 * the dishes to look at before saying that the whole menu is halal.
 *
 * And opening a restaurant (W9, opening-mock.ts), for the same ones: its tables and their codes, the
 * welcome gift, and the step after which guests find it here. And how a restaurant is doing
 * (numbers-mock.ts), its settings (settings-mock.ts), and the gifts and reminders it gives
 * by itself (automations-mock.ts).
 *
 * Run it with `node e2e/supabase-mock.ts` (from apps/web), then build and start the site with
 * NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3199 and
 * NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e_mock. Nothing here is a real key.
 */
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import { canTransition, priceCart } from '@tekmadev/abar-shared/rules';
import {
  type CartLineInput,
  MAX_RECENT_RESTAURANTS,
  type OrderBroadcast,
  type PlacedOrder,
  type PublishedMenu,
  restaurantOrdersTopic,
  type RewardRules,
} from '@tekmadev/abar-shared/schemas';

import { answerAutomations, type AutomationsState } from './automations-mock.ts';
// With their extensions: Node runs this file as it is (type stripping), without a bundler.
import { answerMenuChat } from './chat-mock.ts';
import { accountDeletion, deleteAccount } from './deletion-mock.ts';
import { answerGroup, groupsOnBoard, makeGroup, type MockGroup } from './group-mock.ts';
import {
  addLiveMenu,
  answerMenuEditor,
  guestMenus,
  MENU_EDITOR_ROUTES,
  type MenuEditorState,
  menuFacts,
  newMenuEditorState,
} from './menu-editor-mock.ts';
import {
  answerImportServices,
  answerMenuImport,
  MENU_IMPORT_ROUTES,
  type MenuImportState,
  newMenuImportState,
} from './menu-import-mock.ts';
import { isDays, madeNumbers, seedNumbers } from './numbers-mock.ts';
import {
  answerOpening,
  guestCode,
  guestProfile,
  newOpeningState,
  OPENING_ROUTES,
  openingFacts,
  type OpeningState,
  seedOpening,
} from './opening-mock.ts';
import {
  claimOrderPerks,
  giveGifts,
  orderPerks,
  type StoredOrder,
  type StoredReward,
} from './perks-mock.ts';
import { attachRealtime, type RealtimeMock } from './realtime-mock.ts';
import {
  answerRedeem,
  answerStaff,
  type MockGuest,
  type MockReward,
  newRedeemState,
  type RedeemState,
} from './redeem-mock.ts';
import { answerPointsRewards, type MockPointsReward, newPointsRewards } from './rewards-mock.ts';
import { answerSettings, type MockScreen, SETTINGS_ROUTES } from './settings-mock.ts';
import {
  answerCreateRestaurant,
  answerRestaurantRow,
  answerStorage,
  madeRestaurants,
  newSetupState,
  type SetupState,
} from './setup-mock.ts';
import { answerTurnstile } from './turnstile-mock.ts';

export const SUPABASE_MOCK_PORT = Number(process.env.SUPABASE_MOCK_PORT ?? '3199');
export const SUPABASE_MOCK_URL = `http://127.0.0.1:${String(SUPABASE_MOCK_PORT)}`;
export const SUPABASE_MOCK_KEY = 'sb_publishable_e2e_mock';
/** What the site's server stores logos with, and calls the menu chat and order alerts with. */
export const SUPABASE_MOCK_SECRET_KEY = 'sb_secret_e2e_mock';

/** Made-up cases: a restaurant whose lookups fail, and QR codes. */
export const MOCK = {
  /** Every lookup for this restaurant answers 500, for the "couldn't load" state. */
  failingSlug: 'broken-kitchen',
  /** A live restaurant with nothing published yet. */
  emptySlug: 'quiet-corner',
  /** Petal, paused. */
  pausedSlug: 'petal-paused',
  /** Petal's menu at a restaurant that says all of it is halal, with who certified it. */
  halalSlug: 'cedar-table',
  halalCertifier: 'Example Halal Board',
  /** Bella Casa, table 12. */
  tableCode: '7KQ2MXPA',
  /** Harbour's counter: no table. */
  counterCode: 'H4RBR2CN',
  /** A code whose lookup answers 500. */
  failingCode: 'ERR5RVR9',
  tableLabel: '12',
  /** The code every texted sign-in "sends". */
  smsCode: '123456',
  /** A number whose code can never be sent, for the "couldn't send" state. */
  smsFailingPhone: '+14165550199',
  /** On the stand-in's own address: the Google account its authorize page signs in as. */
  googleCookie: 'mock_google_account',
  /** Bella Casa's tables; the other restaurants have none and take any typed number. */
  bellaTables: ['12', '14'],
  /**
   * Each runs Bella Casa (owner) and Harbour (manager), to set up an Orders screen: one for each
   * test project, as each number may ask for only three codes in 15 minutes. From the 555-01xx
   * numbers no other test uses.
   */
  ownerPhones: ['+14165550181', '+14165550183', '+14165550184', '+14165550186'],
} as const;

/** The restaurants each of `MOCK.ownerPhones` runs, and as what. */
const MANAGED: readonly { slug: string; role: 'owner' | 'manager' }[] = [
  { slug: 'bella-casa', role: 'owner' },
  { slug: 'harbour', role: 'manager' },
];
const PAIRING_MS = 10 * 60 * 1000;
const MAX_DONE_ON_BOARD = 100;

interface SeedAnswers {
  profiles: Record<string, Record<string, unknown>>;
  menus: Record<string, Record<string, unknown>>;
}

function loadSeed(): SeedAnswers {
  const url = new URL(
    '../../../packages/shared/src/schemas/fixtures/seed-public-api.json',
    import.meta.url,
  );
  const seed = JSON.parse(readFileSync(url, 'utf8')) as SeedAnswers;
  const petal = seed.profiles.petal;
  const bella = seed.profiles['bella-casa'];
  const bellaMenu = seed.menus['bella-casa'];
  if (!petal || !bella || !bellaMenu) throw new Error('The seed answers changed shape.');
  return {
    profiles: {
      ...seed.profiles,
      [MOCK.emptySlug]: {
        ...bella,
        id: '00000000-0000-4000-8000-0000000e2e01',
        slug: MOCK.emptySlug,
        name: 'Quiet Corner',
        welcome_offer: null,
      },
      [MOCK.pausedSlug]: {
        ...petal,
        id: '00000000-0000-4000-8000-0000000e2e02',
        slug: MOCK.pausedSlug,
        name: 'Petal (paused)',
        status: 'paused',
        menu_chat: false,
      },
      [MOCK.halalSlug]: {
        ...petal,
        id: '00000000-0000-4000-8000-0000000e2e03',
        slug: MOCK.halalSlug,
        name: 'Cedar Table',
        whole_menu_halal: true,
        halal_certified_by: MOCK.halalCertifier,
      },
    },
    menus: {
      ...seed.menus,
      [MOCK.emptySlug]: {
        ...bellaMenu,
        restaurant_id: '00000000-0000-4000-8000-0000000e2e01',
        menus: [],
      },
      [MOCK.pausedSlug]: {
        ...seed.menus.petal,
        restaurant_id: '00000000-0000-4000-8000-0000000e2e02',
      },
      [MOCK.halalSlug]: {
        ...seed.menus.petal,
        restaurant_id: '00000000-0000-4000-8000-0000000e2e03',
        whole_menu_halal: true,
        halal_certified_by: MOCK.halalCertifier,
      },
    },
  };
}

const QR_CODES: Record<string, Record<string, unknown>> = {
  [MOCK.tableCode]: {
    restaurant_slug: 'bella-casa',
    restaurant_name: 'Bella Casa',
    table_id: '00000000-0000-4000-8000-0000000e2e12',
    table_label: MOCK.tableLabel,
    kind: 'table',
  },
  [MOCK.counterCode]: {
    restaurant_slug: 'harbour',
    restaurant_name: 'Harbour',
    table_id: null,
    table_label: null,
    kind: 'counter',
  },
};

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** The email the profile takes from a Google sign-in, before any typed one; null without one. */
const googleEmail = (diner: Diner) => (diner.google === null ? null : diner.authEmail);

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The code alphabet and lengths (packages/shared/src/constants.ts). */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const REWARD_CODE_LENGTH = 6;
const ACCOUNT_CODE_LENGTH = 8;
const SESSION_SECONDS = 3600;
const DAY_MS = 24 * 60 * 60 * 1000;

interface Diner {
  id: string;
  /** A session with no sign-in yet, as `signInAnonymously` makes: it can only order. */
  anonymous: boolean;
  /** E.164, with the plus; null for an account that signed in only with Google. */
  phone: string | null;
  /** A number asked for with `PUT /user`, until its code confirms it. */
  pendingPhone: string | null;
  /** The Google account that signs in here, if any. */
  google: string | null;
  /** The sign-in email Supabase Auth keeps (Google's), apart from the profile's. */
  authEmail: string | null;
  firstName: string | null;
  email: string | null;
  birthday: { month: number; day: number } | null;
  signedUp: boolean;
}

/** What diners did, until the stand-in stops. */
interface DinerState {
  diners: Map<string, Diner>;
  dinerByPhone: Map<string, string>;
  dinerByGoogle: Map<string, string>;
  /** Google sign-ins on their way back: the code, its Google account and PKCE challenge. */
  googleCodes: Map<string, { account: string; challenge: string }>;
  /** Merge tickets: the token and the account that made it. */
  mergeTickets: Map<string, string>;
  accessTokens: Map<string, string>;
  refreshTokens: Map<string, string>;
  /** Keyed by phone and restaurant: one welcome gift each. */
  rewards: Map<string, StoredReward>;
  orders: Map<string, StoredOrder>;
  /** Tables that order together (`POST /mock/groups`). */
  groups: MockGroup[];
  /** `<diner id> <idempotency key>` to the order it placed. */
  orderKeys: Map<string, string>;
  /** The last daily number given, per restaurant. */
  dailyNumbers: Map<string, number>;
  /** Keyed by the screen session's user id. */
  screens: Map<string, MockScreen>;
  /** One-time pairing codes and what they are for. */
  pairings: Map<string, { slug: string; label: string; expiresAt: number }>;
  /** Restaurants each diner opened, newest first (`record_restaurant_open`). */
  recent: Map<string, string[]>;
  redeem: RedeemState;
  /** Rewards a test made (`POST /mock/rewards`), no diner's. */
  madeRewards: MockReward[];
  /** The rewards for points on the owner's Rewards page. */
  pointsRewards: MockPointsReward[];
  automations: AutomationsState;
  /** Restaurants made in the setup pages, and their logos. */
  setup: SetupState;
  /** Their menus. */
  menuEditor: MenuEditorState;
  /** Their tables, codes and welcome gifts. */
  opening: OpeningState;
  /** Menus on their way from files, and the files. */
  menuImport: MenuImportState;
  /** Set once the server listens: broadcasts go through it. */
  realtime: RealtimeMock | null;
}

function newState(): DinerState {
  return {
    diners: new Map(),
    dinerByPhone: new Map(),
    dinerByGoogle: new Map(),
    googleCodes: new Map(),
    mergeTickets: new Map(),
    accessTokens: new Map(),
    refreshTokens: new Map(),
    rewards: new Map(),
    orders: new Map(),
    groups: [],
    orderKeys: new Map(),
    dailyNumbers: new Map(),
    screens: new Map(),
    pairings: new Map(),
    recent: new Map(),
    redeem: newRedeemState(),
    madeRewards: [],
    pointsRewards: newPointsRewards(),
    automations: new Map(),
    setup: newSetupState(),
    menuEditor: newMenuEditorState(),
    opening: newOpeningState(),
    menuImport: newMenuImportState(),
    realtime: null,
  };
}

const base64Url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** A JWT-shaped token with the claims the site reads. Unsigned: nothing checks it but us. */
function accessTokenFor(diner: Diner, expiresAt: number): string {
  const claims = {
    sub: diner.id,
    role: 'authenticated',
    phone: diner.phone?.slice(1) ?? '',
    email: diner.authEmail ?? '',
    is_anonymous: diner.anonymous,
    user_metadata: diner.google === null ? {} : { full_name: 'Sam Example' },
    exp: expiresAt,
    // Makes every token unique, as Supabase's session ids do.
    session_id: randomUUID(),
  };
  return `${base64Url({ alg: 'none', typ: 'JWT' })}.${base64Url(claims)}.mock`;
}

function newSession(state: DinerState, diner: Diner) {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const accessToken = accessTokenFor(diner, expiresAt);
  const refreshToken = randomUUID();
  state.accessTokens.set(accessToken, diner.id);
  state.refreshTokens.set(refreshToken, diner.id);
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: 'bearer',
    expires_in: SESSION_SECONDS,
    expires_at: expiresAt,
    user: { id: diner.id, phone: diner.phone?.slice(1) ?? '', is_anonymous: diner.anonymous },
  };
}

function bearerDiner(state: DinerState, request: IncomingMessage): Diner | undefined {
  const header = request.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  const id = state.accessTokens.get(token);
  return id === undefined ? undefined : state.diners.get(id);
}

function randomCode(length: number): string {
  return Array.from({ length }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
}

const newRewardCode = () => randomCode(REWARD_CODE_LENGTH);

const E164 = /^\+[1-9]\d{7,14}$/;
const MENU_EDITOR_ROUTE = new RegExp(`^/rest/v1/(${MENU_EDITOR_ROUTES})$`);
const MENU_IMPORT_ROUTE = new RegExp(`^/rest/v1/(${MENU_IMPORT_ROUTES})$`);
const OPENING_ROUTE = new RegExp(`^/rest/v1/(${OPENING_ROUTES})$`);
const SETTINGS_ROUTE = new RegExp(`^/rest/v1/(${SETTINGS_ROUTES})$`);

function newDiner(state: DinerState, fields: Partial<Diner>): Diner {
  const diner: Diner = {
    id: randomUUID(),
    anonymous: false,
    phone: null,
    pendingPhone: null,
    google: null,
    authEmail: null,
    firstName: null,
    email: null,
    birthday: null,
    signedUp: false,
    ...fields,
  };
  state.diners.set(diner.id, diner);
  if (diner.phone !== null) state.dinerByPhone.set(diner.phone, diner.id);
  if (diner.google !== null) state.dinerByGoogle.set(diner.google, diner.id);
  return diner;
}

/** Signs out every session of an account, as deleting it does. */
function forgetSessions(state: DinerState, id: string): void {
  for (const tokens of [state.accessTokens, state.refreshTokens]) {
    for (const [token, owner] of tokens) if (owner === id) tokens.delete(token);
  }
}

/** The cookie the test set on the stand-in's address, as a diner picks an account at Google. */
function cookieValue(request: IncomingMessage, name: string): string | undefined {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return undefined;
}

/** Supabase Auth (`/auth/v1/...`): texted codes and sessions. */
async function answerAuth(
  state: DinerState,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
): Promise<void> {
  const route = `${request.method ?? ''} ${url.pathname}`;
  if (route === 'GET /auth/v1/authorize') {
    // Google, played here: back at once with a code for the account the test picked.
    const back = new URL(url.searchParams.get('redirect_to') ?? '');
    const account = cookieValue(request, MOCK.googleCookie);
    const challenge = url.searchParams.get('code_challenge') ?? '';
    if (
      url.searchParams.get('provider') !== 'google' ||
      account === undefined ||
      challenge === ''
    ) {
      back.searchParams.set('error', 'access_denied');
    } else {
      const code = randomUUID();
      state.googleCodes.set(code, { account, challenge });
      back.searchParams.set('code', code);
    }
    response.writeHead(303, { location: back.toString() }).end();
    return;
  }
  if (route === 'POST /auth/v1/logout') {
    const header = request.headers.authorization ?? '';
    state.accessTokens.delete(header.replace(/^Bearer /, ''));
    response.writeHead(204).end();
    return;
  }
  const body = await readJson(request);
  // Supabase's own check against robots, as on the hosted project once it is switched on: whoever
  // asks for a session or a code without a token is refused, unless it is the site's server.
  if (
    (route === 'POST /auth/v1/signup' || route === 'POST /auth/v1/otp') &&
    request.headers.apikey !== SUPABASE_MOCK_SECRET_KEY
  ) {
    send(response, 400, {
      error_code: 'captcha_failed',
      msg: 'captcha protection: request disallowed (no captcha_token found)',
    });
    return;
  }
  switch (route) {
    case 'POST /auth/v1/signup': {
      // Only anonymous sign-ups come here: the site signs diners up with a texted code.
      send(response, 200, newSession(state, newDiner(state, { anonymous: true })));
      return;
    }
    case 'POST /auth/v1/otp': {
      const phone = typeof body.phone === 'string' ? body.phone : '';
      if (!E164.test(phone)) {
        send(response, 400, { error_code: 'validation_failed', msg: 'Invalid phone number' });
      } else if (phone === MOCK.smsFailingPhone) {
        send(response, 500, { error_code: 'sms_send_failed', msg: 'Error sending SMS' });
      } else {
        send(response, 200, {});
      }
      return;
    }
    case 'POST /auth/v1/verify': {
      const phone = typeof body.phone === 'string' ? body.phone : '';
      const expired = () => {
        send(response, 403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
      };
      if (!E164.test(phone) || body.token !== MOCK.smsCode) {
        expired();
        return;
      }
      if (body.type === 'phone_change') {
        // Confirms the number a signed-in account (Google) asked to add.
        const diner = [...state.diners.values()].find((each) => each.pendingPhone === phone);
        if (diner === undefined || state.dinerByPhone.has(phone)) {
          expired();
          return;
        }
        Object.assign(diner, { phone, pendingPhone: null });
        state.dinerByPhone.set(phone, diner.id);
        send(response, 200, newSession(state, diner));
        return;
      }
      if (body.type !== 'sms') {
        expired();
        return;
      }
      const id = state.dinerByPhone.get(phone);
      const diner =
        (id === undefined ? undefined : state.diners.get(id)) ?? newDiner(state, { phone });
      send(response, 200, newSession(state, diner));
      return;
    }
    case 'PUT /auth/v1/user': {
      const diner = bearerDiner(state, request);
      const phone = typeof body.phone === 'string' ? body.phone : '';
      if (diner === undefined) {
        send(response, 401, { error_code: 'bad_jwt', msg: 'Invalid JWT' });
      } else if (!E164.test(phone)) {
        send(response, 400, { error_code: 'validation_failed', msg: 'Invalid phone number' });
      } else if (state.dinerByPhone.has(phone)) {
        send(response, 422, {
          error_code: 'phone_exists',
          msg: 'A user with this phone number has already been registered',
        });
      } else {
        diner.pendingPhone = phone;
        send(response, 200, { id: diner.id });
      }
      return;
    }
    case 'POST /auth/v1/token': {
      if (url.searchParams.get('grant_type') === 'pkce') {
        const code = typeof body.auth_code === 'string' ? body.auth_code : '';
        const verifier = typeof body.code_verifier === 'string' ? body.code_verifier : '';
        const pending = state.googleCodes.get(code);
        state.googleCodes.delete(code);
        const challenge = createHash('sha256').update(verifier).digest('base64url');
        if (pending?.challenge !== challenge) {
          send(response, 400, { error_code: 'flow_state_not_found', msg: 'Invalid flow state' });
          return;
        }
        const id = state.dinerByGoogle.get(pending.account);
        const diner =
          (id === undefined ? undefined : state.diners.get(id)) ??
          newDiner(state, {
            google: pending.account,
            authEmail: `${pending.account}@example.com`,
          });
        send(response, 200, newSession(state, diner));
        return;
      }
      const token = typeof body.refresh_token === 'string' ? body.refresh_token : '';
      const id = state.refreshTokens.get(token);
      const diner = id === undefined ? undefined : state.diners.get(id);
      if (url.searchParams.get('grant_type') !== 'refresh_token' || diner === undefined) {
        send(response, 400, {
          error_code: 'refresh_token_not_found',
          msg: 'Invalid Refresh Token',
        });
        return;
      }
      state.refreshTokens.delete(token);
      send(response, 200, newSession(state, diner));
      return;
    }
    default: {
      send(response, 404, { message: 'Not found' });
    }
  }
}

/** The diner's own rows and functions, as the signed-in diner (`Authorization: Bearer`). */
async function answerDiner(
  state: DinerState,
  seed: SeedAnswers,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
): Promise<boolean> {
  const editing = MENU_EDITOR_ROUTE.exec(url.pathname)?.[1];
  const importing = MENU_IMPORT_ROUTE.exec(url.pathname)?.[1];
  const opening = OPENING_ROUTE.exec(url.pathname)?.[1];
  const settings = SETTINGS_ROUTE.exec(url.pathname)?.[1];
  const name =
    editing ??
    importing ??
    opening ??
    settings ??
    /^\/rest\/v1\/(guests|legal_acceptances|restaurants|rpc\/(?:create_restaurant|complete_sign_up|save_my_email|get_my_order_perks|claim_order_perks|get_account_deletion|delete_my_account|get_my_rewards|create_merge_ticket|redeem_merge_ticket|place_order|get_my_order|get_managed_restaurants|start_device_pairing|complete_device_pairing|get_orders_board|set_order_status|set_group_member_paid|close_group_from_screen|leave_orders_screen|get_redeem_screen|unlock_redeem|lock_redeem|check_reward|redeem_reward|find_guest|add_bill|undo_bill|get_staff|add_staff|set_staff_pin|remove_staff|get_points_rewards|save_points_reward|set_points_reward_active|get_automations|save_birthday_gift|save_winback_gift|set_reminders|record_restaurant_open|get_restaurant_numbers))$/.exec(
      url.pathname,
    )?.[1];
  if (name === undefined) return false;
  const diner = bearerDiner(state, request);
  if (diner === undefined) {
    send(response, 401, { code: 'PGRST301', message: 'JWT expired' });
    return true;
  }
  const args =
    request.method === 'GET' || request.method === 'DELETE' ? {} : await readJson(request);
  if (editing !== undefined) {
    const own = state.setup.restaurants
      .filter(({ ownerId }) => ownerId === diner.id)
      .map(({ id, columns }) => ({
        id,
        currency: String(columns.currency),
        timezone: String(columns.timezone),
      }));
    send(response, ...answerMenuEditor(state.menuEditor, own, editing, request.method, url, args));
    return true;
  }
  if (importing !== undefined) {
    const own = state.setup.restaurants
      .filter(({ ownerId }) => ownerId === diner.id)
      .map(({ id }) => id);
    send(
      response,
      ...answerMenuImport(state.menuImport, state.menuEditor, own, importing, url, args),
    );
    return true;
  }
  if (opening !== undefined) {
    const seeded = managedRestaurants(seed, diner).find(
      ({ profile }) => profile.id === args.p_restaurant_id,
    );
    if (opening === 'rpc/get_opening' && seeded !== undefined) {
      send(response, 200, seedOpening(seeded.profile));
      return true;
    }
    const own = state.setup.restaurants.filter(({ ownerId }) => ownerId === diner.id);
    const menuOf = (id: string) => menuFacts(state.menuEditor, id);
    send(response, ...answerOpening(state.opening, own, menuOf, opening, args));
    return true;
  }
  if (settings !== undefined) {
    const own = state.setup.restaurants.filter(({ ownerId }) => ownerId === diner.id);
    const seeded = managedRestaurants(seed, diner).map(({ profile }) => profile);
    const screens = [...state.screens.values()];
    send(response, ...answerSettings(own, seeded, screens, settings, args));
    return true;
  }
  switch (name) {
    case 'restaurants': {
      send(response, ...answerRestaurantRow(state.setup, diner.id, request.method, url, args));
      return true;
    }
    case 'rpc/get_restaurant_numbers': {
      const { p_restaurant_id: id, p_days: days } = args;
      const seeded = managedRestaurants(seed, diner).find(({ profile }) => profile.id === id);
      const made = state.setup.restaurants.find(
        (each) => each.id === id && each.ownerId === diner.id,
      );
      if (!isDays(days)) send(response, 400, { code: '22023', message: 'invalid' });
      else if (seeded !== undefined) send(response, 200, seedNumbers(seeded.profile, days));
      else if (made !== undefined) {
        send(response, 200, madeNumbers(openingFacts(state.opening, made), days));
      } else send(response, ...refused);
      return true;
    }
    case 'rpc/create_restaurant': {
      const answer = diner.anonymous
        ? refused
        : answerCreateRestaurant(state.setup, diner.id, Object.keys(seed.profiles), args);
      send(response, ...answer);
      return true;
    }
    case 'guests': {
      send(
        response,
        200,
        diner.firstName === null
          ? []
          : [
              {
                first_name: diner.firstName,
                email: diner.email,
                birthday_month: diner.birthday?.month ?? null,
                birthday_day: diner.birthday?.day ?? null,
              },
            ],
      );
      return true;
    }
    case 'legal_acceptances': {
      send(response, 200, diner.signedUp ? [{ id: randomUUID() }] : []);
      return true;
    }
    case 'rpc/complete_sign_up': {
      // Optional: one left out keeps the one saved. Google's email comes before a typed one.
      const email = typeof args.p_email === 'string' ? args.p_email.trim() : '';
      const firstName = typeof args.p_first_name === 'string' ? args.p_first_name.trim() : '';
      if ((email !== '' && !EMAIL.test(email)) || firstName === '') {
        send(response, 400, { code: '22023', message: 'Invalid sign-up details' });
        return true;
      }
      const month = typeof args.p_birthday_month === 'number' ? args.p_birthday_month : null;
      const day = typeof args.p_birthday_day === 'number' ? args.p_birthday_day : null;
      Object.assign(diner, {
        firstName,
        email: googleEmail(diner) ?? (email === '' ? diner.email : email),
        birthday: month !== null && day !== null ? { month, day } : null,
        signedUp: true,
      });
      giveGifts(state, seed.profiles, diner, newRewardCode);
      send(response, 200, diner.id);
      return true;
    }
    case 'rpc/save_my_email': {
      const email = typeof args.p_email === 'string' ? args.p_email.trim().toLowerCase() : '';
      if (!EMAIL.test(email)) {
        send(response, 400, { code: '22023', message: 'A valid email address is required' });
      } else if (!diner.signedUp) {
        send(response, 403, { code: '42501', message: 'Sign-up is not finished' });
      } else {
        diner.email = googleEmail(diner) ?? email;
        giveGifts(state, seed.profiles, diner, newRewardCode);
        response.writeHead(204).end();
      }
      return true;
    }
    case 'rpc/create_merge_ticket': {
      // As the database: an anonymous session, or an account that signed in only with Google,
      // with nothing else yet.
      const googleOnly = diner.phone === null && diner.google !== null && diner.firstName === null;
      if (!diner.anonymous && !googleOnly) {
        send(response, 403, { code: '42501', message: 'Only an anonymous session can do this' });
        return true;
      }
      const token = randomBytes(32).toString('hex');
      state.mergeTickets.set(token, diner.id);
      send(response, 200, token);
      return true;
    }
    case 'rpc/redeem_merge_ticket': {
      const token = typeof args.p_token === 'string' ? args.p_token : '';
      const fromId = state.mergeTickets.get(token);
      const from = fromId === undefined ? undefined : state.diners.get(fromId);
      if (diner.anonymous) {
        send(response, 403, { code: '42501', message: 'Sign in first' });
        return true;
      }
      if (from === undefined || from.id === diner.id) {
        send(response, 400, { code: '22023', message: 'Unknown merge ticket' });
        return true;
      }
      // Google moves only to an account with a confirmed phone.
      if (from.google !== null && diner.phone === null) {
        send(response, 403, { code: '42501', message: 'Sign in with a confirmed phone first' });
        return true;
      }
      state.mergeTickets.delete(token);
      let ordersMoved = 0;
      for (const stored of state.orders.values()) {
        if (stored.dinerId !== from.id) continue;
        stored.dinerId = diner.id;
        ordersMoved += 1;
      }
      for (const [key, orderId] of [...state.orderKeys]) {
        if (!key.startsWith(`${from.id} `)) continue;
        state.orderKeys.delete(key);
        state.orderKeys.set(`${diner.id} ${key.slice(from.id.length + 1)}`, orderId);
      }
      if (from.anonymous) {
        state.diners.delete(from.id);
        forgetSessions(state, from.id);
      }
      // Google moves to the phone account, which takes its email when it has none; the empty
      // Google-only account goes.
      const google = from.google;
      if (google !== null && diner.google === null) {
        Object.assign(diner, { google, authEmail: diner.authEmail ?? from.authEmail });
        if (diner.firstName !== null) diner.email = googleEmail(diner);
        state.dinerByGoogle.set(google, diner.id);
        state.diners.delete(from.id);
        forgetSessions(state, from.id);
      }
      send(response, 200, {
        orders_moved: ordersMoved,
        orders_skipped: 0,
        push_tokens_moved: 0,
        chat_sessions_moved: 0,
        google_linked: google !== null && diner.google === google,
      });
      return true;
    }
    case 'rpc/place_order': {
      const order = (args.p_order ?? {}) as Record<string, unknown>;
      send(response, 200, placeOrder(state, seed, diner, order));
      return true;
    }
    case 'rpc/get_my_order': {
      const stored = state.orders.get(typeof args.p_order_id === 'string' ? args.p_order_id : '');
      send(response, 200, stored?.dinerId === diner.id ? stored.order : null);
      return true;
    }
    case 'rpc/get_managed_restaurants':
    case 'rpc/start_device_pairing':
    case 'rpc/complete_device_pairing':
    case 'rpc/get_orders_board':
    case 'rpc/set_order_status':
    case 'rpc/set_group_member_paid':
    case 'rpc/close_group_from_screen':
    case 'rpc/leave_orders_screen': {
      const [status, body] = answerScreen(state, seed, diner, name, args);
      send(response, status, body);
      return true;
    }
    case 'rpc/get_redeem_screen':
    case 'rpc/unlock_redeem':
    case 'rpc/lock_redeem':
    case 'rpc/check_reward':
    case 'rpc/redeem_reward':
    case 'rpc/find_guest':
    case 'rpc/add_bill':
    case 'rpc/undo_bill': {
      const screen = state.screens.get(diner.id);
      const [status, body] = answerRedeem(
        state.redeem,
        name,
        args,
        screen?.active === true ? screen : null,
        screen === undefined ? undefined : seed.profiles[screen.slug],
        [...state.rewards.values(), ...state.madeRewards],
      );
      send(response, status, body);
      return true;
    }
    case 'rpc/get_staff':
    case 'rpc/add_staff':
    case 'rpc/set_staff_pin':
    case 'rpc/remove_staff':
    case 'rpc/get_points_rewards':
    case 'rpc/save_points_reward':
    case 'rpc/set_points_reward_active':
    case 'rpc/get_automations':
    case 'rpc/save_birthday_gift':
    case 'rpc/save_winback_gift':
    case 'rpc/set_reminders': {
      const managed = new Map(
        managedRestaurants(seed, diner).map(({ profile }) => [
          String(profile.id),
          {
            slug: String(profile.slug),
            timezone: String(profile.timezone),
            currency: String(profile.currency),
          },
        ]),
      );
      for (const { id, slug } of madeRestaurants(state.setup, diner.id)) {
        managed.set(id, { slug, timezone: 'America/Toronto', currency: 'CAD' });
      }
      const [status, body] = name.includes('points_reward')
        ? answerPointsRewards(state.pointsRewards, name, args, managed)
        : name.includes('staff')
          ? answerStaff(state.redeem, name, args, managed)
          : answerAutomations(state.automations, name, args, managed);
      send(response, status, body);
      return true;
    }
    case 'rpc/record_restaurant_open': {
      // As the database: live and paused restaurants only, newest first, the newest 10 kept, and
      // nothing returned (204).
      const slug = typeof args.p_slug === 'string' ? args.p_slug : '';
      const status = seed.profiles[slug]?.status;
      if (status === 'live' || status === 'paused') {
        const others = (state.recent.get(diner.id) ?? []).filter((each) => each !== slug);
        state.recent.set(diner.id, [slug, ...others].slice(0, MAX_RECENT_RESTAURANTS));
      }
      response.writeHead(204).end();
      return true;
    }
    case 'rpc/get_my_order_perks':
    case 'rpc/claim_order_perks': {
      const stored = state.orders.get(typeof args.p_order_id === 'string' ? args.p_order_id : '');
      const answer =
        name === 'rpc/get_my_order_perks'
          ? orderPerks(state, seed.profiles, diner, stored)
          : claimOrderPerks(state, seed.profiles, diner, stored, newRewardCode);
      send(response, 200, answer);
      return true;
    }
    case 'rpc/get_account_deletion':
    case 'rpc/delete_my_account': {
      const runsRestaurant =
        managedRestaurants(seed, diner).length > 0 ||
        state.setup.restaurants.some(({ ownerId }) => ownerId === diner.id);
      if (name === 'rpc/get_account_deletion') {
        send(response, 200, accountDeletion(state, diner, runsRestaurant));
        return true;
      }
      const answer = deleteAccount(state, diner, runsRestaurant);
      if (answer.ok) forgetSessions(state, diner.id);
      send(response, 200, answer);
      return true;
    }
    default: {
      // rpc/get_my_rewards
      const rows = [...state.rewards.values()]
        .filter((reward) => reward.dinerId === diner.id)
        .map((reward) => myReward(seed, diner, reward));
      send(response, 200, rows);
      return true;
    }
  }
}

const issue = (line: number, code: string) => ({ ok: false, issues: [{ line, code }] });

/**
 * `place_order`, as the database places it: the restaurant, the table and every line priced
 * again from the published menu, and the same order again for a key already used.
 */
function placeOrder(
  state: DinerState,
  seed: SeedAnswers,
  diner: Diner,
  input: Record<string, unknown>,
): unknown {
  const key = `${diner.id} ${typeof input.idempotencyKey === 'string' ? input.idempotencyKey : ''}`;
  const placed = state.orders.get(state.orderKeys.get(key) ?? '');
  if (placed !== undefined) return { ok: true, replayed: true, order: placed.order };

  const slug = typeof input.restaurantSlug === 'string' ? input.restaurantSlug : '';
  const profile = seed.profiles[slug];
  const menu = seed.menus[slug] as PublishedMenu | undefined;
  if (profile?.status !== 'live' || menu === undefined) return issue(-1, 'restaurant_unavailable');
  if (profile.ordering_mode === 'loyalty_only') return issue(-1, 'ordering_off');

  const issues: { line: number; code: string }[] = [];
  const typed = typeof input.tableLabel === 'string' ? input.tableLabel.trim() : '';
  const tables: readonly string[] = slug === 'bella-casa' ? MOCK.bellaTables : [];
  const table = tables.find((label) => label.toLowerCase() === typed.toLowerCase());
  if (tables.length > 0 && typed === '') issues.push({ line: -1, code: 'table_required' });
  else if (tables.length > 0 && table === undefined) {
    issues.push({ line: -1, code: 'table_not_found' });
  }

  const lines = (Array.isArray(input.lines) ? input.lines : []) as CartLineInput[];
  const priced = priceCart(menu, lines, new Date());
  if (!priced.ok) issues.unshift(...priced.issues);
  if (!priced.ok || issues.length > 0) return { ok: false, issues };

  const dailyNumber = (state.dailyNumbers.get(slug) ?? 0) + 1;
  state.dailyNumbers.set(slug, dailyNumber);
  const now = new Date().toISOString();
  const notes =
    typeof input.notes === 'string' && input.notes.trim() !== '' ? input.notes.trim() : null;
  const order: PlacedOrder = {
    id: randomUUID(),
    restaurant_id: menu.restaurant_id,
    daily_number: dailyNumber,
    status: 'new',
    channel: 'web',
    table_label: table ?? (typed === '' ? null : typed),
    notes,
    subtotal_cents: priced.subtotalCents,
    currency: priced.currency,
    cancel_reason: null,
    created_at: now,
    updated_at: now,
    items: priced.lines.map((line) => ({ ...line })),
  };
  const guestId = diner.signedUp ? diner.id : null;
  state.orders.set(order.id, { dinerId: diner.id, guestId, slug, order });
  state.orderKeys.set(key, order.id);
  broadcastOrder(state, 'INSERT', order);
  return { ok: true, replayed: false, order };
}

/** `POST /mock/orders/<id>`: moves an order along, as the kitchen does on the Orders screen. */
async function moveOrder(
  state: DinerState,
  seed: SeedAnswers,
  request: IncomingMessage,
  response: ServerResponse,
  orderId: string,
): Promise<void> {
  const stored = state.orders.get(orderId);
  const body = await readJson(request);
  const statuses = ['accepted', 'preparing', 'ready', 'served', 'cancelled'];
  if (stored === undefined || typeof body.status !== 'string' || !statuses.includes(body.status)) {
    send(response, 404, { message: 'No such order or status' });
    return;
  }
  stored.order = {
    ...stored.order,
    status: body.status as PlacedOrder['status'],
    cancel_reason: typeof body.cancel_reason === 'string' ? body.cancel_reason : null,
    updated_at: new Date().toISOString(),
  };
  orderMoved(state, seed, stored);
  send(response, 200, stored.order);
}

/** What the database's triggers do once an order moved: its guest's gift, and the broadcast. */
function orderMoved(state: DinerState, seed: SeedAnswers, { guestId, order }: StoredOrder): void {
  const guest = guestId === null ? undefined : state.diners.get(guestId);
  if (guest !== undefined) giveGifts(state, seed.profiles, guest, newRewardCode);
  broadcastOrder(state, 'UPDATE', order);
}

/** What the database's trigger sends on `orders:<restaurant id>` when an order is placed or moves. */
function broadcastOrder(state: DinerState, operation: 'INSERT' | 'UPDATE', order: PlacedOrder) {
  const payload: OrderBroadcast = {
    operation,
    record: {
      id: order.id,
      restaurant_id: order.restaurant_id,
      daily_number: order.daily_number,
      status: order.status,
      subtotal_cents: order.subtotal_cents,
      currency: order.currency,
      table_label: order.table_label,
      cancel_reason: order.cancel_reason,
      created_at: order.created_at,
      updated_at: order.updated_at,
    },
  };
  state.realtime?.broadcast(restaurantOrdersTopic(order.restaurant_id), operation, payload);
}

/** The restaurants this account runs: those of `MANAGED`, for each of `MOCK.ownerPhones`. */
function managedRestaurants(seed: SeedAnswers, diner: Diner) {
  const runs =
    !diner.anonymous && (MOCK.ownerPhones as readonly (string | null)[]).includes(diner.phone);
  if (!runs) return [];
  return MANAGED.flatMap(({ slug, role }) => {
    const profile = seed.profiles[slug];
    return profile === undefined ? [] : [{ profile, role }];
  });
}

const refused = [403, { code: '42501', message: 'permission denied' }] as const;

/** What an Orders screen shows of its restaurant: one of the seed's, or one a test made. */
function screenProfile(
  state: DinerState,
  seed: SeedAnswers,
  slug: string,
): Record<string, unknown> | undefined {
  const made = state.setup.restaurants.find((each) => each.slug === slug);
  return made === undefined ? seed.profiles[slug] : { ...made.columns, id: made.id, slug };
}

/** The Orders screen's functions (DATA_MODEL, "Orders screens"), as the caller. */
function answerScreen(
  state: DinerState,
  seed: SeedAnswers,
  diner: Diner,
  name: string,
  args: Record<string, unknown>,
): readonly [number, unknown] {
  const managed = managedRestaurants(seed, diner);
  const screen = state.screens.get(diner.id);
  const active = screen?.active === true ? screen : undefined;
  switch (name) {
    case 'rpc/get_managed_restaurants': {
      return [
        200,
        [
          ...managed.map(({ profile, role }) => ({
            id: profile.id,
            slug: profile.slug,
            name: profile.name,
            status: profile.status,
            logo_path: profile.logo_path,
            role,
          })),
          ...madeRestaurants(state.setup, diner.id),
        ].sort((a, b) => String(a.name).localeCompare(String(b.name))),
      ];
    }
    case 'rpc/start_device_pairing': {
      const id = args.p_restaurant_id;
      const target = [
        ...managed.map(({ profile }) => profile),
        ...madeRestaurants(state.setup, diner.id),
      ].find((each) => each.id === id);
      const label = typeof args.p_label === 'string' ? args.p_label.trim() : '';
      if (target === undefined) return refused;
      if (label === '' || label.length > 60) {
        return [400, { code: '22023', message: 'Invalid screen name' }];
      }
      const code = randomBytes(32).toString('hex');
      state.pairings.set(code, {
        slug: String(target.slug),
        label,
        expiresAt: Date.now() + PAIRING_MS,
      });
      return [200, code];
    }
    case 'rpc/complete_device_pairing': {
      if (!diner.anonymous) return [200, { ok: false, error: 'not_anonymous' }];
      if (screen !== undefined) return [200, { ok: false, error: 'already_paired' }];
      const code = typeof args.p_code === 'string' ? args.p_code : '';
      const pairing = state.pairings.get(code);
      state.pairings.delete(code);
      const profile = pairing === undefined ? undefined : screenProfile(state, seed, pairing.slug);
      if (pairing === undefined || pairing.expiresAt < Date.now() || profile === undefined) {
        return [200, { ok: false, error: 'expired' }];
      }
      const added: MockScreen = {
        id: randomUUID(),
        label: pairing.label,
        slug: pairing.slug,
        active: true,
        pairedAt: new Date().toISOString(),
        seenAt: null,
      };
      state.screens.set(diner.id, added);
      return [
        200,
        { ok: true, device: { id: added.id, label: added.label, restaurant_id: profile.id } },
      ];
    }
    case 'rpc/get_orders_board': {
      const profile = active === undefined ? undefined : screenProfile(state, seed, active.slug);
      if (active === undefined || profile === undefined) return [200, null];
      active.seenAt = new Date().toISOString();
      const orders = [...state.orders.values()]
        .filter((stored) => stored.slug === active.slug)
        .map((stored) => stored.order);
      const finished = (order: PlacedOrder) =>
        order.status === 'served' || order.status === 'cancelled';
      const done = orders.filter(finished).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      return [
        200,
        {
          restaurant: {
            id: profile.id,
            slug: profile.slug,
            name: profile.name,
            logo_path: profile.logo_path,
            theme: profile.theme,
            timezone: profile.timezone,
            currency: profile.currency,
          },
          device: { id: active.id, label: active.label },
          active: orders
            .filter((order) => !finished(order))
            .sort((a, b) => a.created_at.localeCompare(b.created_at)),
          done: done.slice(0, MAX_DONE_ON_BOARD),
          done_count: done.length,
          groups: groupsOnBoard(state.groups, active.slug, state.orders),
          server_time: new Date().toISOString(),
        },
      ];
    }
    case 'rpc/set_order_status': {
      if (active === undefined) return refused;
      const stored = state.orders.get(typeof args.p_order_id === 'string' ? args.p_order_id : '');
      if (stored?.slug !== active.slug) {
        return [200, { ok: false, error: 'not_found' }];
      }
      const from = args.p_from as PlacedOrder['status'];
      const to = args.p_to as PlacedOrder['status'];
      if (stored.order.status !== from) {
        return [200, { ok: false, error: 'changed', order: stored.order }];
      }
      if (!canTransition(from, to)) return [200, { ok: false, error: 'not_allowed' }];
      const reason = typeof args.p_reason === 'string' ? args.p_reason.trim() : '';
      if (to === 'cancelled' && reason === '')
        return [200, { ok: false, error: 'reason_required' }];
      stored.order = {
        ...stored.order,
        status: to,
        cancel_reason: to === 'cancelled' ? reason : stored.order.cancel_reason,
        updated_at: new Date().toISOString(),
      };
      orderMoved(state, seed, stored);
      return [200, { ok: true, order: stored.order }];
    }
    case 'rpc/set_group_member_paid':
    case 'rpc/close_group_from_screen': {
      if (active === undefined) return [200, { ok: false, error: 'not_found' }];
      const { answer, changed } = answerGroup(state.groups, name, args, active.slug);
      if (changed !== null) {
        const topic = restaurantOrdersTopic(String(seed.profiles[active.slug]?.id));
        state.realtime?.broadcast(topic, 'group', { group_id: changed });
      }
      return answer;
    }
    default: {
      // rpc/leave_orders_screen
      if (screen === undefined) return [200, false];
      screen.active = false;
      return [200, true];
    }
  }
}

/** A reward as `get_my_rewards()` returns it, with the offer's rules as they were. */
function myReward(seed: SeedAnswers, diner: Diner, reward: StoredReward) {
  const profile = seed.profiles[reward.slug] ?? {};
  const theme = profile.theme as { colors?: unknown } | null | undefined;
  return {
    id: reward.id,
    code: reward.code,
    status: reward.redeemedAt === null ? 'active' : 'redeemed',
    issued_at: reward.issuedAt.toISOString(),
    expires_at: reward.expiresAt.toISOString(),
    redeemed_at: reward.redeemedAt?.toISOString() ?? null,
    rules_snapshot: reward.rules,
    title: reward.title,
    reward_description: reward.description,
    restaurant_slug: reward.slug,
    restaurant_name: profile.name ?? '',
    logo_path: profile.logo_path ?? null,
    theme: theme ?? null,
    page_theme: profile.page_theme ?? null,
    first_name: diner.firstName ?? '',
    currency: profile.currency ?? 'CAD',
    timezone: profile.timezone ?? 'America/Toronto',
    starts_at: reward.startsAt?.toISOString() ?? null,
  };
}

/** `POST /mock/rewards`: a reward at a restaurant, claimed by nobody in particular. */
function makeReward(state: DinerState, input: Record<string, unknown>): MockReward {
  const days = typeof input.days_left === 'number' ? input.days_left : 13;
  const reward: MockReward = {
    id: randomUUID(),
    code: newRewardCode(),
    slug: 'bella-casa',
    title: typeof input.title === 'string' ? input.title : 'Happy birthday',
    description:
      typeof input.description === 'string'
        ? input.description
        : 'A free dessert in your birthday week.',
    ...(typeof input.points_spent === 'number' ? { pointsSpent: input.points_spent } : {}),
    rules: {
      kind: typeof input.points_spent === 'number' ? 'custom' : 'birthday',
      minSpendCents: null,
      dineInOnly: false,
      validDays: null,
      validTime: null,
      expiryDays: 14,
      ...(input.rules as Partial<RewardRules> | undefined),
    },
    ...(typeof input.starts_in_hours === 'number'
      ? { startsAt: new Date(Date.now() + input.starts_in_hours * (DAY_MS / 24)) }
      : {}),
    expiresAt: new Date(Date.now() + days * DAY_MS),
    redeemedAt: null,
    redeemedBy: null,
    guest: {
      firstName: typeof input.first_name === 'string' ? input.first_name : 'Sam',
      joinedAt: new Date(Date.now() - 30 * DAY_MS),
      visits: 2,
    },
  };
  if (typeof input.slug === 'string') reward.slug = input.slug;
  state.madeRewards.push(reward);
  return reward;
}

/** `POST /mock/guests`: a guest at Bella Casa, for staff to give points to. */
function makeGuest(state: DinerState, input: Record<string, unknown>): MockGuest {
  const count = (value: unknown, otherwise: number) =>
    typeof value === 'number' ? value : otherwise;
  const guest: MockGuest = {
    code: randomCode(ACCOUNT_CODE_LENGTH),
    firstName: typeof input.first_name === 'string' ? input.first_name : 'Sam',
    points: count(input.points, 0),
    orderCents: count(input.order_cents, 0),
    tableOrderCents: typeof input.table_order_cents === 'number' ? input.table_order_cents : null,
    visits: count(input.visits, 2),
    recentBill: null,
  };
  state.redeem.guests.push(guest);
  return guest;
}

/** `POST /mock/groups`: a table at Bella Casa that orders together, with its first round. */
function makeTable(state: DinerState, seed: SeedAnswers, input: Record<string, unknown>) {
  const slug = 'bella-casa';
  const profile = seed.profiles[slug];
  const dailyNumber = (state.dailyNumbers.get(slug) ?? 0) + 1;
  state.dailyNumbers.set(slug, dailyNumber);
  const { group, order } = makeGroup(slug, {
    restaurantId: String(profile?.id),
    currency: String(profile?.currency),
    dailyNumber,
    table: typeof input.table === 'string' ? input.table : '12',
  });
  state.groups.push(group);
  state.orders.set(order.id, { dinerId: '', guestId: null, slug, order });
  broadcastOrder(state, 'INSERT', order);
  return { group_id: group.group.id, number: order.daily_number };
}

/** The session of a new Orders screen, without pairing one by hand. */
function makeScreen(state: DinerState, input: Record<string, unknown>) {
  const diner = newDiner(state, { anonymous: true });
  state.screens.set(diner.id, {
    id: randomUUID(),
    label: typeof input.label === 'string' ? input.label : 'Counter',
    slug: typeof input.slug === 'string' ? input.slug : 'bella-casa',
    active: true,
    pairedAt: new Date().toISOString(),
    seenAt: null,
  });
  return newSession(state, diner);
}

/** The session of the person with this number, without texting them a code. */
function makeSession(state: DinerState, input: Record<string, unknown>) {
  const phone = typeof input.phone === 'string' ? input.phone : '';
  const known = state.diners.get(state.dinerByPhone.get(phone) ?? '');
  return newSession(state, known ?? newDiner(state, { phone }));
}

/**
 * `POST /mock/menus`: a restaurant of this person's own, with Bella Casa's menu live in it, or with
 * no menu yet, and open to guests or not.
 */
function makeMenuRestaurant(
  state: DinerState,
  seed: SeedAnswers,
  input: Record<string, unknown>,
): unknown {
  const session = makeSession(state, input);
  const [, body] = answerCreateRestaurant(
    state.setup,
    session.user.id,
    Object.keys(seed.profiles),
    { p_name: input.restaurant, p_request_id: randomUUID(), p_timezone: 'America/Toronto' },
  );
  const { restaurant } = body as { restaurant: { id: string; slug: string } };
  if (input.live !== false) {
    addLiveMenu(
      state.menuEditor,
      restaurant.id,
      seed.menus['bella-casa'] as PublishedMenu,
      Array.isArray(input.review) ? input.review.map(String) : [],
    );
  }
  const made = state.setup.restaurants.find(({ id }) => id === restaurant.id);
  if (input.open === true && made !== undefined) {
    Object.assign(made.columns, {
      city: 'Toronto',
      region: 'ON',
      hours: Array.from({ length: 7 }, (_, day) => ({ day, open: '00:00', close: '23:59' })),
      status: 'live',
    });
  }
  if (input.test === true && made !== undefined) {
    // Open for an hour, three days from now.
    const day = (new Date().getUTCDay() + 3) % 7;
    Object.assign(made.columns, {
      hours: [{ day, open: '12:00', close: '13:00' }],
      order_any_time: false,
    });
  }
  if (Array.isArray(input.check) && made !== undefined) {
    made.columns.dishes_to_check = input.check.map(String);
  }
  return { session, slug: restaurant.slug };
}

/** Counts per function, so a test can check that a scan was counted once. */
export const calls: Record<string, number> = {};

export function createSupabaseMock(): Server {
  const seed = loadSeed();
  const state = newState();
  const server = createServer((request, response) => {
    void (async () => {
      const url = new URL(request.url ?? '/', SUPABASE_MOCK_URL);
      if (url.pathname === '/health') {
        send(response, 200, { ok: true });
        return;
      }
      if (await answerStorage(state.setup, SUPABASE_MOCK_SECRET_KEY, request, response, url)) {
        return;
      }
      if (await answerTurnstile(request, response, url, readJson)) return;
      const currencyOf = (id: string) =>
        String(state.setup.restaurants.find((each) => each.id === id)?.columns.currency);
      if (
        await answerImportServices(
          state.menuImport,
          state.menuEditor,
          currencyOf,
          SUPABASE_MOCK_SECRET_KEY,
          request,
          response,
          url,
        )
      ) {
        return;
      }
      // The browser itself opens the authorize page, without the key, as with Supabase.
      const authorizing = request.method === 'GET' && url.pathname === '/auth/v1/authorize';
      const key = request.headers.apikey;
      if (!authorizing && key !== SUPABASE_MOCK_KEY && key !== SUPABASE_MOCK_SECRET_KEY) {
        send(response, 401, { message: 'Invalid API key' });
        return;
      }
      if (url.pathname.startsWith('/auth/v1/')) {
        await answerAuth(state, request, response, url);
        return;
      }
      if (url.pathname === '/functions/v1/menu-chat') {
        await answerMenuChat(request, response, {
          keys: { publishable: [SUPABASE_MOCK_KEY], secret: [SUPABASE_MOCK_SECRET_KEY] },
          menuOf: (slug) => (seed.menus[slug] as PublishedMenu | undefined) ?? null,
          dinerOf: (accessToken) => {
            const id = state.accessTokens.get(accessToken);
            return id === undefined ? null : { id, preferences: [] };
          },
        });
        return;
      }
      if (await answerDiner(state, seed, request, response, url)) return;
      if (request.method === 'GET' && url.pathname === '/mock/recent-restaurants') {
        // The restaurants the diner with this number opened, newest first.
        const id = state.dinerByPhone.get(url.searchParams.get('phone') ?? '');
        send(response, 200, id === undefined ? [] : (state.recent.get(id) ?? []));
        return;
      }
      if (request.method === 'POST' && url.pathname === '/mock/realtime/drop') {
        state.realtime?.dropAll();
        send(response, 200, { ok: true });
        return;
      }
      if (request.method === 'POST' && url.pathname === '/mock/rewards') {
        send(response, 200, makeReward(state, await readJson(request)));
        return;
      }
      if (request.method === 'POST' && url.pathname === '/mock/guests') {
        send(response, 200, makeGuest(state, await readJson(request)));
        return;
      }
      if (request.method === 'POST' && url.pathname === '/mock/groups') {
        send(response, 200, makeTable(state, seed, await readJson(request)));
        return;
      }
      if (request.method === 'POST' && url.pathname === '/mock/menus') {
        send(response, 200, makeMenuRestaurant(state, seed, await readJson(request)));
        return;
      }
      if (request.method === 'POST' && url.pathname === '/mock/screens') {
        send(response, 200, makeScreen(state, await readJson(request)));
        return;
      }
      if (request.method === 'POST' && url.pathname === '/mock/sessions') {
        send(response, 200, makeSession(state, await readJson(request)));
        return;
      }
      const moving = /^\/mock\/orders\/([0-9a-f-]{36})$/.exec(url.pathname)?.[1];
      if (request.method === 'POST' && moving !== undefined) {
        await moveOrder(state, seed, request, response, moving);
        return;
      }
      const match = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url.pathname);
      if (request.method !== 'POST' || !match) {
        send(response, 404, { message: 'Not found' });
        return;
      }
      const name = match[1] ?? '';
      calls[name] = (calls[name] ?? 0) + 1;
      const args = await readJson(request);
      const slug = typeof args.p_slug === 'string' ? args.p_slug : '';
      switch (name) {
        case 'get_restaurant_profile': {
          if (slug === MOCK.failingSlug) {
            send(response, 500, { message: 'Boom' });
            return;
          }
          const made = state.setup.restaurants.find((each) => each.slug === slug);
          const profile =
            made === undefined
              ? seed.profiles[slug]
              : guestProfile(state.opening, made, seed.profiles['bella-casa'] ?? {});
          send(response, 200, profile ? [profile] : []);
          return;
        }
        case 'get_published_menu': {
          if (slug === MOCK.failingSlug) {
            send(response, 500, { message: 'Boom' });
            return;
          }
          const made = state.setup.restaurants.find(
            (each) => each.slug === slug && each.columns.status !== 'draft',
          );
          send(
            response,
            200,
            made === undefined
              ? (seed.menus[slug] ?? null)
              : guestMenus(state.menuEditor, {
                  id: made.id,
                  currency: String(made.columns.currency),
                  timezone: String(made.columns.timezone),
                }),
          );
          return;
        }
        case 'resolve_qr_code': {
          const code = typeof args.p_code === 'string' ? args.p_code : '';
          if (code === MOCK.failingCode) {
            send(response, 500, { message: 'Boom' });
            return;
          }
          const row = QR_CODES[code] ?? guestCode(state.opening, state.setup.restaurants, code);
          send(response, 200, row ? [row] : []);
          return;
        }
        default: {
          send(response, 404, { message: `No function ${name}` });
          return;
        }
      }
    })();
  });
  // A screen joins its own restaurant's topic, while it is a screen.
  state.realtime = attachRealtime(server, {
    key: SUPABASE_MOCK_KEY,
    mayJoin: (topic, accessToken) => {
      const id = state.accessTokens.get(accessToken);
      const screen = id === undefined ? undefined : state.screens.get(id);
      const profile = screen?.active === true ? screenProfile(state, seed, screen.slug) : undefined;
      return profile !== undefined && topic === restaurantOrdersTopic(String(profile.id));
    },
  });
  return server;
}

if (import.meta.main) {
  createSupabaseMock().listen(SUPABASE_MOCK_PORT, '127.0.0.1', () => {
    console.warn(`Supabase stand-in on ${SUPABASE_MOCK_URL}`);
  });
}

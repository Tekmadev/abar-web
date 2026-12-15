/**
 * A stand-in for Supabase's REST API, for end-to-end tests, Lighthouse and local work on the
 * diner pages without a database. It answers the three public functions a restaurant's page
 * uses with the seed's own answers (packages/shared/src/schemas/fixtures/seed-public-api.json,
 * fictional restaurants), plus a few made-up cases the seed does not have.
 *
 * It also stands in for the parts of Supabase Auth and the diner's own data that the welcome
 * gift uses (W4): texting a code (always MOCK.smsCode, nothing is sent), checking it, sessions,
 * the profile reads, `complete_sign_up`, `claim_welcome` and `get_my_rewards`. It keeps what
 * diners do in memory until it stops, with the database's rule of one welcome gift per phone
 * number per restaurant. Tests use fictional 555-01xx numbers.
 *
 * Run it with `node e2e/supabase-mock.ts` (from apps/web), then build and start the site with
 * NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3199 and
 * NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e_mock. Nothing here is a real key.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

export const SUPABASE_MOCK_PORT = Number(process.env.SUPABASE_MOCK_PORT ?? '3199');
export const SUPABASE_MOCK_URL = `http://127.0.0.1:${String(SUPABASE_MOCK_PORT)}`;
export const SUPABASE_MOCK_KEY = 'sb_publishable_e2e_mock';

/** Made-up cases: a restaurant whose lookups fail, and QR codes. */
export const MOCK = {
  /** Every lookup for this restaurant answers 500, for the "couldn't load" state. */
  failingSlug: 'broken-kitchen',
  /** A live restaurant with nothing published yet. */
  emptySlug: 'quiet-corner',
  /** Petal, paused. */
  pausedSlug: 'petal-paused',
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
} as const;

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

/** The reward code alphabet and length (packages/shared/src/constants.ts). */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const REWARD_CODE_LENGTH = 6;
const SESSION_SECONDS = 3600;
const DAY_MS = 24 * 60 * 60 * 1000;

interface Diner {
  id: string;
  /** E.164, with the plus. */
  phone: string;
  firstName: string | null;
  email: string | null;
  birthday: { month: number; day: number } | null;
  signedUp: boolean;
}

interface StoredReward {
  id: string;
  code: string;
  dinerId: string;
  slug: string;
  issuedAt: Date;
  expiresAt: Date;
}

/** What diners did, until the stand-in stops. */
interface DinerState {
  diners: Map<string, Diner>;
  dinerByPhone: Map<string, string>;
  accessTokens: Map<string, string>;
  refreshTokens: Map<string, string>;
  /** Keyed by phone and restaurant: one welcome gift each. */
  rewards: Map<string, StoredReward>;
}

function newState(): DinerState {
  return {
    diners: new Map(),
    dinerByPhone: new Map(),
    accessTokens: new Map(),
    refreshTokens: new Map(),
    rewards: new Map(),
  };
}

const base64Url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** A JWT-shaped token with the claims the site reads. Unsigned: nothing checks it but us. */
function accessTokenFor(diner: Diner, expiresAt: number): string {
  const claims = {
    sub: diner.id,
    role: 'authenticated',
    phone: diner.phone.slice(1),
    email: diner.email ?? '',
    is_anonymous: false,
    user_metadata: {},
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
    user: { id: diner.id, phone: diner.phone.slice(1) },
  };
}

function bearerDiner(state: DinerState, request: IncomingMessage): Diner | undefined {
  const header = request.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  const id = state.accessTokens.get(token);
  return id === undefined ? undefined : state.diners.get(id);
}

function rewardCode(): string {
  return Array.from(
    { length: REWARD_CODE_LENGTH },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  ).join('');
}

const E164 = /^\+[1-9]\d{7,14}$/;

/** Supabase Auth (`/auth/v1/...`): texted codes and sessions. */
async function answerAuth(
  state: DinerState,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
): Promise<void> {
  const route = `${request.method ?? ''} ${url.pathname}`;
  if (route === 'POST /auth/v1/logout') {
    const header = request.headers.authorization ?? '';
    state.accessTokens.delete(header.replace(/^Bearer /, ''));
    response.writeHead(204).end();
    return;
  }
  const body = await readJson(request);
  switch (route) {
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
      if (body.type !== 'sms' || !E164.test(phone) || body.token !== MOCK.smsCode) {
        send(response, 403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
        return;
      }
      let id = state.dinerByPhone.get(phone);
      if (id === undefined) {
        id = randomUUID();
        state.dinerByPhone.set(phone, id);
        state.diners.set(id, {
          id,
          phone,
          firstName: null,
          email: null,
          birthday: null,
          signedUp: false,
        });
      }
      const diner = state.diners.get(id);
      if (diner === undefined) throw new Error('A diner went missing.');
      send(response, 200, newSession(state, diner));
      return;
    }
    case 'POST /auth/v1/token': {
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
  const name =
    /^\/rest\/v1\/(guests|legal_acceptances|rpc\/(?:complete_sign_up|claim_welcome|get_my_rewards))$/.exec(
      url.pathname,
    )?.[1];
  if (name === undefined) return false;
  const diner = bearerDiner(state, request);
  if (diner === undefined) {
    send(response, 401, { code: 'PGRST301', message: 'JWT expired' });
    return true;
  }
  const args = request.method === 'POST' ? await readJson(request) : {};
  switch (name) {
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
      const email = typeof args.p_email === 'string' ? args.p_email.trim() : '';
      const firstName = typeof args.p_first_name === 'string' ? args.p_first_name.trim() : '';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || firstName === '') {
        send(response, 400, { code: '22023', message: 'Invalid sign-up details' });
        return true;
      }
      const month = typeof args.p_birthday_month === 'number' ? args.p_birthday_month : null;
      const day = typeof args.p_birthday_day === 'number' ? args.p_birthday_day : null;
      Object.assign(diner, {
        firstName,
        email,
        birthday: month !== null && day !== null ? { month, day } : null,
        signedUp: true,
      });
      send(response, 200, diner.id);
      return true;
    }
    case 'rpc/claim_welcome': {
      const slug = typeof args.p_slug === 'string' ? args.p_slug : '';
      const [result, rewardId] = claimWelcome(state, seed, diner, slug);
      send(response, 200, [{ result, reward_id: rewardId }]);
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

/** `claim_welcome`: one welcome gift per phone number per restaurant. */
function claimWelcome(
  state: DinerState,
  seed: SeedAnswers,
  diner: Diner,
  slug: string,
): [string, string | null] {
  if (!diner.signedUp) return ['sign_up_needed', null];
  const profile = seed.profiles[slug];
  if (profile?.status !== 'live') return ['unavailable', null];
  const offer = profile.welcome_offer as { expiry_days: number } | null;
  if (offer === null) return ['no_offer', null];
  const key = `${diner.phone} ${slug}`;
  const existing = state.rewards.get(key);
  if (existing !== undefined) {
    // The number's gift belongs to another account (one made with Google, say).
    return existing.dinerId === diner.id
      ? ['already_claimed', existing.id]
      : ['claimed_on_another_account', null];
  }
  const issuedAt = new Date();
  const reward: StoredReward = {
    id: randomUUID(),
    code: rewardCode(),
    dinerId: diner.id,
    slug,
    issuedAt,
    expiresAt: new Date(issuedAt.getTime() + offer.expiry_days * DAY_MS),
  };
  state.rewards.set(key, reward);
  return ['claimed', reward.id];
}

/** A reward as `get_my_rewards()` returns it, with the offer's rules as they were. */
function myReward(seed: SeedAnswers, diner: Diner, reward: StoredReward) {
  const profile = seed.profiles[reward.slug] ?? {};
  const offer = (profile.welcome_offer ?? {}) as Record<string, unknown>;
  const start = offer.valid_start_time as string | null;
  const end = offer.valid_end_time as string | null;
  const theme = profile.theme as { colors?: unknown } | null | undefined;
  return {
    id: reward.id,
    code: reward.code,
    status: 'active',
    issued_at: reward.issuedAt.toISOString(),
    expires_at: reward.expiresAt.toISOString(),
    redeemed_at: null,
    rules_snapshot: {
      kind: 'welcome',
      minSpendCents: offer.min_spend_cents ?? null,
      dineInOnly: offer.dine_in_only ?? false,
      validDays: offer.valid_days ?? null,
      validTime: start && end ? { start: start.slice(0, 5), end: end.slice(0, 5) } : null,
      expiryDays: offer.expiry_days ?? 14,
    },
    title: offer.title ?? '',
    reward_description: offer.reward_description ?? '',
    restaurant_slug: reward.slug,
    restaurant_name: profile.name ?? '',
    logo_path: profile.logo_path ?? null,
    theme: theme ?? null,
    page_theme: profile.page_theme ?? null,
    first_name: diner.firstName ?? '',
  };
}

/** Counts per function, so a test can check that a scan was counted once. */
export const calls: Record<string, number> = {};

export function createSupabaseMock(): Server {
  const seed = loadSeed();
  const state = newState();
  return createServer((request, response) => {
    void (async () => {
      const url = new URL(request.url ?? '/', SUPABASE_MOCK_URL);
      if (url.pathname === '/health') {
        send(response, 200, { ok: true });
        return;
      }
      if (request.headers.apikey !== SUPABASE_MOCK_KEY) {
        send(response, 401, { message: 'Invalid API key' });
        return;
      }
      if (url.pathname.startsWith('/auth/v1/')) {
        await answerAuth(state, request, response, url);
        return;
      }
      if (await answerDiner(state, seed, request, response, url)) return;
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
          const profile = seed.profiles[slug];
          send(response, 200, profile ? [profile] : []);
          return;
        }
        case 'get_published_menu': {
          if (slug === MOCK.failingSlug) {
            send(response, 500, { message: 'Boom' });
            return;
          }
          send(response, 200, seed.menus[slug] ?? null);
          return;
        }
        case 'resolve_qr_code': {
          const code = typeof args.p_code === 'string' ? args.p_code : '';
          if (code === MOCK.failingCode) {
            send(response, 500, { message: 'Boom' });
            return;
          }
          const row = QR_CODES[code];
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
}

if (import.meta.main) {
  createSupabaseMock().listen(SUPABASE_MOCK_PORT, '127.0.0.1', () => {
    console.warn(`Supabase stand-in on ${SUPABASE_MOCK_URL}`);
  });
}

/**
 * A stand-in for Supabase's REST API, for end-to-end tests, Lighthouse and local work on the
 * diner pages without a database. It answers the three public functions a restaurant's page
 * uses with the seed's own answers (packages/shared/src/schemas/fixtures/seed-public-api.json,
 * fictional restaurants), plus a few made-up cases the seed does not have.
 *
 * Run it with `node e2e/supabase-mock.ts` (from apps/web), then build and start the site with
 * NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3199 and
 * NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e_mock. Nothing here is a real key.
 */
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

/** Counts per function, so a test can check that a scan was counted once. */
export const calls: Record<string, number> = {};

export function createSupabaseMock(): Server {
  const seed = loadSeed();
  return createServer((request, response) => {
    void (async () => {
      const url = new URL(request.url ?? '/', SUPABASE_MOCK_URL);
      if (url.pathname === '/health') {
        send(response, 200, { ok: true });
        return;
      }
      const match = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url.pathname);
      if (request.method !== 'POST' || !match) {
        send(response, 404, { message: 'Not found' });
        return;
      }
      if (request.headers.apikey !== SUPABASE_MOCK_KEY) {
        send(response, 401, { message: 'Invalid API key' });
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

/**
 * Setting up a restaurant in the Supabase stand-in (supabase-mock.ts): `create_restaurant`, a
 * member's own row of `restaurants`, and the logo in storage, with the database's rules
 * (docs/DATA_MODEL.md, "Creating a restaurant").
 */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { MAX_DRAFT_RESTAURANTS, REGIONS_WITHOUT_ORDERS } from '@tekmadev/abar-shared/constants';

/** The columns the setup pages read and save, with what the rest of the stand-in shows. */
export interface MockRestaurant {
  id: string;
  slug: string;
  ownerId: string;
  requestId: string;
  columns: Record<string, unknown>;
}

export interface SetupState {
  restaurants: MockRestaurant[];
  /** Stored pictures by their path in the bucket. */
  pictures: Map<string, Buffer>;
}

export const newSetupState = (): SetupState => ({ restaurants: [], pictures: new Map() });

type Answer = readonly [number, unknown];

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** "Joe's Café" is joes-cafe, as `private.slug_from_name` makes it. */
function slugOf(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug.length >= 2 ? slug : 'restaurant';
}

const managed = ({ id, slug, columns }: MockRestaurant) => ({
  id,
  slug,
  name: columns.name,
  status: columns.status,
  logo_path: columns.logo_path,
  role: 'owner',
});

/** The restaurants this person made, as `get_managed_restaurants` lists them. */
export const madeRestaurants = (state: SetupState, dinerId: string) =>
  state.restaurants.filter(({ ownerId }) => ownerId === dinerId).map(managed);

export function answerCreateRestaurant(
  state: SetupState,
  dinerId: string,
  taken: readonly string[],
  args: Record<string, unknown>,
): Answer {
  const requestId = text(args.p_request_id);
  const own = state.restaurants.filter(({ ownerId }) => ownerId === dinerId);
  let restaurant = own.find((each) => each.requestId === requestId);
  if (restaurant === undefined) {
    if (own.filter(({ columns }) => columns.status === 'draft').length >= MAX_DRAFT_RESTAURANTS) {
      return [200, { ok: false, error: 'too_many_drafts' }];
    }
    const base = slugOf(text(args.p_name));
    const slugs = [...taken, ...state.restaurants.map(({ slug }) => slug)];
    let slug = base;
    for (let n = 2; slugs.includes(slug); n += 1) slug = `${base}-${String(n)}`;
    restaurant = {
      id: randomUUID(),
      slug,
      ownerId: dinerId,
      requestId,
      columns: {
        name: text(args.p_name),
        status: 'draft',
        timezone: text(args.p_timezone),
        currency: 'CAD',
        ordering_mode: 'abar_screen',
        external_order_url: null,
        cuisine: null,
        phone: null,
        address_line1: null,
        city: null,
        region: null,
        postal_code: null,
        hours: [],
        google_review_url: null,
        logo_path: null,
        theme: null,
        page_theme: null,
      },
    };
    state.restaurants.push(restaurant);
  }
  return [200, { ok: true, restaurant: managed(restaurant) }];
}

/** The database's `private.region_takes_orders`. */
export const takesOrdersThere = (region: unknown) =>
  !REGIONS_WITHOUT_ORDERS.some((each) => each === region);

/** `GET` and `PATCH /rest/v1/restaurants?id=eq.<id>`: no row for someone else's restaurant. */
export function answerRestaurantRow(
  state: SetupState,
  dinerId: string,
  method: string | undefined,
  url: URL,
  changes: Record<string, unknown>,
): Answer {
  const id = url.searchParams.get('id')?.replace(/^eq\./, '');
  const restaurant = state.restaurants.find((each) => each.id === id && each.ownerId === dinerId);
  if (restaurant === undefined) return [200, []];
  if (method === 'PATCH') {
    const unknown = Object.keys(changes).find(
      (column) => !(column in restaurant.columns) || column === 'status' || column === 'page_theme',
    );
    if (unknown !== undefined) return [403, { code: '42501', message: `No grant for ${unknown}` }];
    const { columns } = restaurant;
    const before = takesOrdersThere(columns.region);
    Object.assign(columns, changes);
    // The database's trigger hold_ordering.
    if (!takesOrdersThere(columns.region)) columns.ordering_mode = 'loyalty_only';
    else if (!before && columns.external_order_url === null) columns.ordering_mode = 'abar_screen';
  }
  const row: Record<string, unknown> = { ...restaurant.columns, id, slug: restaurant.slug };
  const select = url.searchParams.get('select') ?? '';
  if (select === '*') return [200, [row]];
  const columns = select.split(',');
  return [200, [Object.fromEntries(columns.map((column) => [column, row[column] ?? null]))]];
}

const BUCKET = '/storage/v1/object/restaurant-media/';
const PUBLIC_BUCKET = '/storage/v1/object/public/restaurant-media/';

/** Storage: pictures anyone may read, from any site, and only the secret key writes. */
export async function answerStorage(
  state: SetupState,
  secretKey: string,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
): Promise<boolean> {
  if (request.method === 'GET' && url.pathname.startsWith(PUBLIC_BUCKET)) {
    const picture = state.pictures.get(url.pathname.slice(PUBLIC_BUCKET.length));
    response.writeHead(picture === undefined ? 400 : 200, {
      'access-control-allow-origin': '*',
      'content-type': picture === undefined ? 'application/json' : 'image/webp',
    });
    response.end(picture ?? '{}');
    return true;
  }
  if (!url.pathname.startsWith(BUCKET)) return false;
  const allowed = request.headers.apikey === secretKey;
  const path = url.pathname.slice(BUCKET.length);
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  if (allowed && request.method === 'POST') state.pictures.set(path, Buffer.concat(chunks));
  if (allowed && request.method === 'DELETE') state.pictures.delete(path);
  response.writeHead(allowed ? 200 : 403, { 'content-type': 'application/json' });
  response.end('{}');
  return true;
}

import 'server-only';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type {
  ManagedRestaurant,
  RestaurantOpening,
  RestaurantSetup,
} from '@tekmadev/abar-shared/schemas';
import type { NextRequest } from 'next/server';

import { UserApiError } from '@/lib/auth/user-api';
import { publicEnv } from '@/lib/env/public';
import { reportServerError } from '@/lib/report-server-error';
import { areaBasePath } from '@/lib/routing/areas';

import { getOpening } from './opening-api';
import { type CardRestaurant, giftOnCard, type PrintedCode, printedCodes } from './opening-flow';
import { getRestaurantSetup } from './setup-api';
import { startDashboard } from './start';

/** What the QR codes page and its files are made from. */
export interface CodesData {
  opening: RestaurantOpening;
  setup: RestaurantSetup;
}

export async function loadCodes(accessToken: string, restaurantId: string): Promise<CodesData> {
  const [opening, setup] = await Promise.all([
    getOpening(accessToken, restaurantId),
    getRestaurantSetup(accessToken, restaurantId),
  ]);
  if (setup === null) throw new UserApiError('refused', 'The restaurant has no row to read');
  return { opening, setup };
}

export const cardRestaurant = (
  { slug }: Pick<ManagedRestaurant, 'slug'>,
  { opening, setup }: CodesData,
): CardRestaurant => ({
  name: setup.name,
  slug,
  hasLogo: setup.logo_path !== null,
  theme: setup.theme?.colors ?? null,
  currency: opening.currency,
  takesOrders: opening.takes_orders,
  gift: giftOnCard(opening.gift),
});

/** The codes a file was asked for: `?code=<one code>`, or every one without it. */
export interface CodesFile extends CodesData {
  restaurant: ManagedRestaurant;
  codes: PrintedCode[];
}

/**
 * Answers a link to a file of codes (`?restaurant=<slug>`, `?code=`): `make` draws it. Someone
 * signed out goes to the page, which signs them in. Nothing but the person's own restaurants and
 * their own codes is ever drawn.
 */
export async function answerCodesFile(
  request: NextRequest,
  make: (file: CodesFile) => Promise<Response>,
): Promise<Response> {
  const query = request.nextUrl.searchParams;
  const slug = query.get('restaurant') ?? undefined;
  const wanted = query.get('code');
  const start = await startDashboard(slug, loadCodes);
  if (start.kind === 'signed_out' || start.kind === 'no_restaurant') {
    const host = request.headers.get('host') ?? request.nextUrl.host;
    const page = `${areaBasePath('dashboard', host, publicEnv.NEXT_PUBLIC_ROOT_DOMAIN)}/codes`;
    return new Response(null, { status: 303, headers: { location: page } });
  }
  if (start.kind === 'failed') return refusal(503);
  // `startDashboard` falls back to the first restaurant, which is not the one asked for.
  if (start.restaurant.slug !== slug) return refusal(404);
  const codes = printedCodes(start.page.opening).filter(
    ({ code }) => wanted === null || code === wanted,
  );
  if (codes.length === 0) return refusal(404);
  try {
    return await make({ ...start.page, restaurant: start.restaurant, codes });
  } catch (error) {
    await reportServerError(error, 'codes');
    return refusal(500);
  }
}

const refusal = (status: number) =>
  new Response(tStaff('codesPage.errors.download'), {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });

/** A file for this person only, under a name that says what it is. */
export const codesFile = (
  body: Uint8Array,
  type: string,
  { name, save }: { name: string; save: boolean },
) =>
  new Response(new Uint8Array(body), {
    headers: {
      'content-type': type,
      'content-disposition': `${save ? 'attachment' : 'inline'}; filename="${name}"`,
      'cache-control': 'private, no-store',
      'x-robots-tag': 'noindex',
    },
  });

/** "bella-casa-patio-3": a file name from the restaurant's address and the table's name. */
export function fileName(slug: string, label: string | null): string {
  const table = (label ?? '')
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/[^\w-]/g, '')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return table === '' ? slug : `${slug}-${/^\d/.test(table) ? `table-${table}` : table}`;
}

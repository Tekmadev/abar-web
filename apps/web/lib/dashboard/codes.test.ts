/** @vitest-environment node */
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GET as picture } from '@/app/(dashboard)/dashboard/codes/picture/route';
import { GET as print } from '@/app/(dashboard)/dashboard/codes/print/route';
import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';
import { FAKE_COUNTER, fakeGift, fakeOpening, fakeTables } from '@/test/opening-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';
import { fakeSetup } from '@/test/setup-fixture';

import { fileName } from './codes';

const mocks = vi.hoisted(() => ({
  readSession: vi.fn(),
  getManagedRestaurants: vi.fn(),
  getRestaurantSetup: vi.fn(),
  getOpening: vi.fn(),
  reportServerError: vi.fn(),
  printLogo: vi.fn(),
  tableCardsPdf: vi.fn(),
  codePicture: vi.fn(),
}));
vi.mock('@/lib/auth/server', () => ({ readSession: mocks.readSession }));
vi.mock('@/lib/orders-screen/api', () => ({ getManagedRestaurants: mocks.getManagedRestaurants }));
vi.mock('./setup-api', () => ({ getRestaurantSetup: mocks.getRestaurantSetup }));
vi.mock('./opening-api', () => ({ getOpening: mocks.getOpening }));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));
vi.mock('@/lib/print/logo', () => ({ printLogo: mocks.printLogo }));
vi.mock('@/lib/print/table-pdf', () => ({ tableCardsPdf: mocks.tableCardsPdf }));
vi.mock('@/lib/print/code-picture', () => ({ codePicture: mocks.codePicture }));

const BELLA = fakeManagedRestaurant();
const TABLES = fakeTables('1', 'Patio 3');
const CODE = TABLES[1]?.code ?? '';
const ask = (file: 'print' | 'picture', query: string, host = 'dashboard.abar.food') =>
  (file === 'print' ? print : picture)(
    new NextRequest(`https://${host}/codes/${file}?${query}`, { headers: { host } }),
  );
const drawn = () => {
  const [cards, about] = mocks.tableCardsPdf.mock.lastCall as [
    { table: string | null; hasLogo: boolean; gift: string | null }[],
    { title: string },
  ];
  return { cards, about };
};

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.readSession.mockResolvedValue(fakeSession());
  mocks.getManagedRestaurants.mockResolvedValue([BELLA]);
  mocks.getRestaurantSetup.mockResolvedValue(fakeSetup({ logo_path: 'bella-casa/logo.png' }));
  mocks.getOpening.mockResolvedValue(
    fakeOpening({ tables: TABLES, counter: FAKE_COUNTER, gift: fakeGift() }),
  );
  mocks.printLogo.mockResolvedValue(Buffer.from('logo'));
  mocks.tableCardsPdf.mockResolvedValue(new TextEncoder().encode('%PDF'));
  mocks.codePicture.mockResolvedValue(Buffer.from('png'));
});

describe('the cards to print', () => {
  it('are every code, for the person alone', async () => {
    const answer = await ask('print', 'restaurant=bella-casa');
    expect(answer.status).toBe(200);
    expect(Object.fromEntries(answer.headers)).toMatchObject({
      'content-type': 'application/pdf',
      'content-disposition': 'inline; filename="bella-casa-qr.pdf"',
      'cache-control': 'private, no-store',
    });
    await expect(answer.text()).resolves.toBe('%PDF');
    expect(drawn().cards.map(({ table }) => table)).toEqual(['Table 1', 'Patio 3', null]);
    expect(drawn().cards[0]).toMatchObject({ hasLogo: true, gift: 'A free dessert' });
    expect(drawn().about.title).toBe(`Bella Casa · ${tStaff('codesPage.title')}`);
  });

  it('can be one, and do without a logo that cannot be read', async () => {
    mocks.printLogo.mockResolvedValue(null);
    const answer = await ask('print', `restaurant=bella-casa&code=${CODE}`);
    expect(answer.headers.get('content-disposition')).toContain('"bella-casa-patio-3-qr.pdf"');
    expect(drawn().cards).toMatchObject([{ table: 'Patio 3', hasLogo: false }]);
  });
});

describe('a code as a picture', () => {
  it('is saved under the name of its table', async () => {
    const answer = await ask('picture', `restaurant=bella-casa&code=${CODE}`);
    expect(answer.headers.get('content-type')).toBe('image/png');
    expect(answer.headers.get('content-disposition')).toBe(
      'attachment; filename="bella-casa-patio-3-qr.png"',
    );
    expect(mocks.codePicture).toHaveBeenCalledWith(`https://abar.food/q/${CODE}`);
  });
});

describe('a file nobody should get', () => {
  it('sends someone signed out, or without a restaurant, to the page', async () => {
    mocks.readSession.mockResolvedValueOnce(null);
    const answer = await ask('print', 'restaurant=bella-casa');
    expect(answer.status).toBe(303);
    expect(answer.headers.get('location')).toBe('/codes');
    mocks.getManagedRestaurants.mockResolvedValueOnce([]);
    const local = await ask('print', 'restaurant=bella-casa', 'localhost:3000');
    expect(local.headers.get('location')).toBe('/dashboard/codes');
  });

  it("is not made of a restaurant or a code that is not the person's", async () => {
    for (const query of ['restaurant=harbour', '', 'restaurant=bella-casa&code=ZZZZ9999']) {
      const answer = await ask('print', query);
      expect(answer.status, query).toBe(404);
      await expect(answer.text()).resolves.toBe(tStaff('codesPage.errors.download'));
    }
    expect(mocks.tableCardsPdf).not.toHaveBeenCalled();
  });

  it('says so when the database is out of reach, or the file cannot be drawn', async () => {
    mocks.getOpening.mockRejectedValueOnce(new UserApiError('unavailable', 'offline'));
    expect((await ask('print', 'restaurant=bella-casa')).status).toBe(503);
    mocks.getRestaurantSetup.mockResolvedValueOnce(null);
    expect((await ask('print', 'restaurant=bella-casa')).status).toBe(503);
    const bug = new Error('boom');
    mocks.tableCardsPdf.mockRejectedValueOnce(bug);
    expect((await ask('print', 'restaurant=bella-casa')).status).toBe(500);
    expect(mocks.reportServerError).toHaveBeenCalledWith(bug, 'codes');
  });
});

describe('the name of a file', () => {
  it('says which restaurant and which table, in plain letters', () => {
    expect(fileName('bella-casa', null)).toBe('bella-casa');
    expect(fileName('bella-casa', '12')).toBe('bella-casa-table-12');
    expect(fileName('bella-casa', 'Café "A" / 2')).toBe('bella-casa-cafe-a-2');
    expect(fileName('bella-casa', 'টেবিল')).toBe('bella-casa');
  });
});

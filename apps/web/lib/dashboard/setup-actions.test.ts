/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as UserApi from '@/lib/auth/user-api';
import { UserApiError } from '@/lib/auth/user-api';
import { fakeSession } from '@/test/auth-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';

import type * as Logo from './logo';
import { LOGO_MAX_BYTES } from './logo-limits';
import { checkBasics, swatchTheme, typedBasics } from './setup-flow';

const later = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock('next/server', () => ({
  after: (task: () => unknown) => {
    later.push(task);
  },
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({ refresh }));
const mocks = vi.hoisted(() => ({
  currentSession: vi.fn(),
  getManagedRestaurants: vi.fn(),
  createRestaurant: vi.fn(),
  saveRestaurantSetup: vi.fn(),
  makeLogo: vi.fn(),
  storeLogo: vi.fn(),
  deleteLogo: vi.fn(),
  reportServerError: vi.fn(),
}));
vi.mock('@/lib/auth/server', () => ({ currentSession: mocks.currentSession }));
vi.mock('@/lib/orders-screen/api', () => ({ getManagedRestaurants: mocks.getManagedRestaurants }));
vi.mock('./setup-api', () => ({
  createRestaurant: mocks.createRestaurant,
  saveRestaurantSetup: mocks.saveRestaurantSetup,
}));
vi.mock('./logo', async (original) => ({
  LogoStoreError: (await original<typeof Logo>()).LogoStoreError,
  makeLogo: mocks.makeLogo,
  storeLogo: mocks.storeLogo,
  deleteLogo: mocks.deleteLogo,
}));
vi.mock('@/lib/auth/user-api', async (original) => ({
  UserApiError: (await original<typeof UserApi>()).UserApiError,
}));
vi.mock('@/lib/report-server-error', () => ({ reportServerError: mocks.reportServerError }));

const { saveBasicsAction, saveColorAction, uploadLogoAction } = await import('./setup-actions');
const { LogoStoreError } = await import('./logo');

const OWNER = fakeSession();
const BELLA = fakeManagedRestaurant({ logo_path: null });
const REQUEST = '3f2c1b0a-9d8e-4c7b-8a69-5f4e3d2c1b0a';
const { basics: BASICS } = checkBasics(
  { ...typedBasics(null), name: 'Bella Casa' },
  { whole: false },
);
const finishLater = () => Promise.all(later.splice(0).map((task) => task()));

beforeEach(() => {
  later.length = 0;
  refresh.mockReset();
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.currentSession.mockResolvedValue(OWNER);
  mocks.getManagedRestaurants.mockResolvedValue([BELLA]);
  mocks.saveRestaurantSetup.mockResolvedValue(BELLA.slug);
  mocks.deleteLogo.mockResolvedValue(undefined);
  mocks.reportServerError.mockResolvedValue(undefined);
});

describe('saveBasicsAction', () => {
  it('makes the restaurant the first time, then saves its details', async () => {
    mocks.createRestaurant.mockResolvedValue({ ok: true, restaurant: BELLA });
    await expect(saveBasicsAction(null, REQUEST, BASICS)).resolves.toEqual({
      ok: true,
      slug: BELLA.slug,
    });
    expect(mocks.createRestaurant).toHaveBeenCalledWith(OWNER.accessToken, {
      requestId: REQUEST,
      name: 'Bella Casa',
      timezone: 'America/Toronto',
    });
    expect(mocks.saveRestaurantSetup).toHaveBeenCalledWith(OWNER.accessToken, BELLA.id, BASICS);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('only saves a restaurant there is', async () => {
    await expect(saveBasicsAction(BELLA.id, REQUEST, BASICS)).resolves.toMatchObject({ ok: true });
    expect(mocks.createRestaurant).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledOnce();
    mocks.saveRestaurantSetup.mockResolvedValue(null);
    await expect(saveBasicsAction(BELLA.id, REQUEST, BASICS)).resolves.toEqual({
      ok: false,
      error: 'not_found',
    });
  });

  it('says when someone has too many unfinished restaurants', async () => {
    mocks.createRestaurant.mockResolvedValue({ ok: false, error: 'too_many_drafts' });
    await expect(saveBasicsAction(null, REQUEST, BASICS)).resolves.toEqual({
      ok: false,
      error: 'too_many_drafts',
    });
    expect(mocks.saveRestaurantSetup).not.toHaveBeenCalled();
  });

  it('sends nothing on that is not one of these details', async () => {
    const invalid = { ok: false, error: 'invalid' };
    for (const details of [
      null,
      { ...BASICS, name: '' },
      { ...BASICS, status: 'live' },
      { ...BASICS, google_review_url: 'javascript:alert(1)' },
      { ...BASICS, region: 'NY' },
    ]) {
      await expect(saveBasicsAction(BELLA.id, REQUEST, details)).resolves.toEqual(invalid);
    }
    await expect(saveBasicsAction(null, 'again', BASICS)).resolves.toEqual(invalid);
    await expect(saveBasicsAction('bella-casa', REQUEST, BASICS)).resolves.toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(mocks.createRestaurant).not.toHaveBeenCalled();
    expect(mocks.saveRestaurantSetup).not.toHaveBeenCalled();
  });

  it('asks to sign in again, and says when the database is out of reach', async () => {
    mocks.currentSession.mockResolvedValueOnce(null);
    await expect(saveBasicsAction(BELLA.id, REQUEST, BASICS)).resolves.toEqual({
      ok: false,
      error: 'signed_out',
    });
    mocks.createRestaurant.mockRejectedValue(new UserApiError('unavailable', 'not there yet'));
    await expect(saveBasicsAction(null, REQUEST, BASICS)).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
  });
});

describe('saveColorAction', () => {
  const savedTheme = () =>
    (mocks.saveRestaurantSetup.mock.calls.at(-1)?.[2] as { theme: unknown }).theme;

  it('works the theme out from the color, and never takes one from the browser', async () => {
    await expect(saveColorAction(BELLA.id, { base: '#8C1C2B', key: 'deeper' })).resolves.toEqual({
      ok: true,
    });
    expect(savedTheme()).toEqual({
      colors: swatchTheme('#8C1C2B', 'deeper').colors,
      source: 'owner_pick',
    });
    await saveColorAction(BELLA.id, { base: '#0B5FA5', key: 'own' });
    expect(savedTheme()).toMatchObject({ source: 'owner_hex' });

    mocks.saveRestaurantSetup.mockClear();
    for (const choice of [
      { base: 'red', key: 'logo' },
      { base: '#8C1C2B', key: 'brightest' },
      { base: '#8C1C2B', key: 'logo', colors: { primary: '#FFFFFF' } },
    ]) {
      await expect(saveColorAction(BELLA.id, choice)).resolves.toEqual({
        ok: false,
        error: 'invalid',
      });
    }
    expect(mocks.saveRestaurantSetup).not.toHaveBeenCalled();
  });

  it('says when the restaurant is not theirs', async () => {
    mocks.saveRestaurantSetup.mockResolvedValue(null);
    const choice = { base: '#8C1C2B', key: 'logo' };
    const notFound = { ok: false, error: 'not_found' };
    await expect(saveColorAction(BELLA.id, choice)).resolves.toEqual(notFound);
    await expect(saveColorAction('bella-casa', choice)).resolves.toEqual(notFound);
  });
});

describe('uploadLogoAction', () => {
  const form = (bytes: BlobPart = 'picture') => {
    const data = new FormData();
    data.set('logo', new Blob([bytes], { type: 'image/png' }));
    return data;
  };
  const NEW = `${BELLA.id}/logo/new`;
  const OLD = `${BELLA.id}/logo/old`;
  beforeEach(() => {
    mocks.makeLogo.mockResolvedValue({ ok: true, webp: Buffer.from('webp') });
    mocks.storeLogo.mockResolvedValue(NEW);
  });

  it('stores the logo, saves where it is, and deletes the one before', async () => {
    mocks.getManagedRestaurants.mockResolvedValue([{ ...BELLA, logo_path: OLD }]);
    await expect(uploadLogoAction(BELLA.id, form())).resolves.toEqual({ ok: true, logoPath: NEW });
    expect(mocks.saveRestaurantSetup).toHaveBeenCalledWith(OWNER.accessToken, BELLA.id, {
      logo_path: NEW,
    });
    expect(mocks.deleteLogo).not.toHaveBeenCalled();
    await finishLater();
    expect(mocks.deleteLogo).toHaveBeenCalledWith(BELLA.id, OLD);
  });

  it('stores nothing for someone who does not run the restaurant', async () => {
    mocks.getManagedRestaurants.mockResolvedValue([]);
    await expect(uploadLogoAction(BELLA.id, form())).resolves.toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(mocks.makeLogo).not.toHaveBeenCalled();
    expect(mocks.storeLogo).not.toHaveBeenCalled();
  });

  it('keeps no logo that could not be saved', async () => {
    mocks.saveRestaurantSetup.mockResolvedValue(null);
    await expect(uploadLogoAction(BELLA.id, form())).resolves.toMatchObject({
      error: 'not_found',
    });
    await finishLater();
    expect(mocks.deleteLogo).toHaveBeenCalledWith(BELLA.id, NEW);
  });

  it('refuses what is no picture before it looks at it', async () => {
    const refused = { ok: false, error: 'not_an_image' };
    const words = new FormData();
    words.set('logo', 'a logo');
    for (const data of [
      null,
      new FormData(),
      words,
      form(''),
      form('x'.repeat(LOGO_MAX_BYTES + 1)),
    ]) {
      await expect(uploadLogoAction(BELLA.id, data)).resolves.toEqual(refused);
    }
    expect(mocks.getManagedRestaurants).not.toHaveBeenCalled();
    mocks.makeLogo.mockResolvedValue({ ok: false, error: 'too_small' });
    await expect(uploadLogoAction(BELLA.id, form())).resolves.toEqual({
      ok: false,
      error: 'too_small',
    });
  });

  it('reports storage that does not answer, and a logo that stayed behind', async () => {
    const down = new LogoStoreError('Storage did not answer (POST)');
    mocks.storeLogo.mockRejectedValueOnce(down);
    await expect(uploadLogoAction(BELLA.id, form())).resolves.toEqual({
      ok: false,
      error: 'unavailable',
    });
    await finishLater();
    expect(mocks.reportServerError).toHaveBeenCalledWith(down, 'setup');
    const stuck = new LogoStoreError('Storage answered 500 (DELETE)');
    mocks.deleteLogo.mockRejectedValueOnce(stuck);
    await expect(uploadLogoAction(BELLA.id, form())).resolves.toMatchObject({ ok: true });
    await finishLater();
    expect(mocks.reportServerError).toHaveBeenCalledWith(stuck, 'setup');
  });
});

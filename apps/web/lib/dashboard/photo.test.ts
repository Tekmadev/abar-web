/** @vitest-environment node */
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/env/server', () => ({ serverEnv: { SUPABASE_SECRET_KEY: 'sb_secret_test' } }));
vi.mock('@/lib/env/public', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199' },
}));

const { deletePhoto, makePhoto, photoRestaurant, storePhoto } = await import('./photo');
const { MediaStoreError } = await import('./media-store');

const RESTAURANT = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const OTHER = '8b9c0d1e-2f3a-4b4c-9d5e-6f7a8b9c0d1f';
const PHOTO = '3f2c1b0a-9d8e-4c7b-8a69-5f4e3d2c1b0a';

const plate = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#C4622D' } });

describe('makePhoto', () => {
  it('makes both sizes guests get, with nothing left of the file but its picture', async () => {
    const taken = await plate(1200, 900)
      .withExif({ IFD3: { GPSLatitude: '45/1 25/1 0/1' } })
      .jpeg()
      .toBuffer();
    expect((await sharp(taken).metadata()).exif).toBeDefined();
    const made = await makePhoto(taken);
    if (!made.ok) throw new Error(made.error);
    for (const [webp, width, height] of [
      [made.card, 480, 360],
      [made.sheet, 1200, 900],
    ] as const) {
      const metadata = await sharp(webp).metadata();
      expect(metadata).toMatchObject({ format: 'webp', width, height });
      expect(metadata.exif).toBeUndefined();
    }
  });

  it('refuses what is no picture, a picture it does not open, and a small one', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"/>';
    for (const bytes of [Buffer.from('not a picture'), Buffer.from(svg), new Uint8Array(0)]) {
      await expect(makePhoto(bytes)).resolves.toEqual({ ok: false, error: 'not_an_image' });
    }
    const huge = await plate(3000, 3000).png().toBuffer();
    await expect(makePhoto(huge)).resolves.toEqual({ ok: false, error: 'not_an_image' });
    const small = await plate(400, 300).png().toBuffer();
    await expect(makePhoto(small)).resolves.toEqual({ ok: false, error: 'too_small' });
  });
});

describe('a stored photo', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const calls = () =>
    fetchMock.mock.calls.map(([url, init]) => [
      init?.method,
      (url as string).replace('http://127.0.0.1:3199/storage/v1/object/', ''),
    ]);
  beforeEach(() => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response('{}')));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });
  const MADE = { card: Buffer.from('card'), sheet: Buffer.from('sheet') };

  it('gets a folder of its own, with both sizes in it', async () => {
    const path = await storePhoto(RESTAURANT, MADE);
    expect(photoRestaurant(path)).toBe(RESTAURANT);
    expect(calls()).toEqual([
      ['POST', `restaurant-media/${path}/card.webp`],
      ['POST', `restaurant-media/${path}/sheet.webp`],
    ]);
    await expect(storePhoto(RESTAURANT, MADE)).resolves.not.toBe(path);
    fetchMock.mockImplementation(() => Promise.resolve(new Response('{}', { status: 500 })));
    await expect(storePhoto(RESTAURANT, MADE)).rejects.toBeInstanceOf(MediaStoreError);
  });

  it("is deleted from the restaurant's own folder only", async () => {
    for (const path of [
      'seed/bella-casa/margherita',
      `${OTHER}/items/${PHOTO}`,
      `${RESTAURANT}/logo/${PHOTO}`,
      `${RESTAURANT}/items/../logo`,
      `${RESTAURANT}/items/${PHOTO}/..`,
    ]) {
      await deletePhoto(RESTAURANT, path);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    await deletePhoto(RESTAURANT, `${RESTAURANT}/items/${PHOTO}`);
    expect(calls()).toEqual([
      ['DELETE', `restaurant-media/${RESTAURANT}/items/${PHOTO}/card.webp`],
      ['DELETE', `restaurant-media/${RESTAURANT}/items/${PHOTO}/sheet.webp`],
    ]);
  });
});

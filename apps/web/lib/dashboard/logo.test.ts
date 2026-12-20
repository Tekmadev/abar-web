/** @vitest-environment node */
import { colors } from '@tekmadev/abar-shared/tokens';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted((): { SUPABASE_SECRET_KEY: string | undefined } => ({
  SUPABASE_SECRET_KEY: 'sb_secret_test',
}));
vi.mock('@/lib/env/server', () => ({ serverEnv: env }));
vi.mock('@/lib/env/public', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199' },
}));

const { deleteLogo, makeLogo, storeLogo } = await import('./logo');
const { MediaStoreError } = await import('./media-store');

const RESTAURANT = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** A made-up logo: a bar of `color` across a field of `field`. */
const logo = (color: string, field: string | typeof CLEAR, width = 400, height = 400) =>
  sharp({ create: { width, height, channels: 4, background: field } }).composite([
    {
      input: {
        create: {
          width: Math.round(width / 2),
          height: Math.round(height / 4),
          channels: 4,
          background: color,
        },
      },
    },
  ]);

async function made(bytes: Uint8Array) {
  const result = await makeLogo(bytes);
  if (!result.ok) throw new Error(result.error);
  const { data, info } = await sharp(result.webp).raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => {
    const start = (y * info.width + x) * info.channels;
    return [...data.subarray(start, start + 3)];
  };
  return { metadata: await sharp(result.webp).metadata(), at };
}
const rgb = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
/** WebP is lossy: the same color to the eye. */
function expectColor(actual: number[], expected: number[]) {
  actual.forEach((value, at) => {
    expect(Math.abs(value - (expected[at] ?? 0))).toBeLessThan(8);
  });
}

describe('makeLogo', () => {
  it('makes a square WebP, with white behind a logo cut out of its background', async () => {
    const { metadata, at } = await made(await logo('#8C1C2B', CLEAR).png().toBuffer());
    expect(metadata).toMatchObject({ format: 'webp', width: 256, height: 256, hasAlpha: false });
    expectColor(at(2, 2), rgb(colors.surface));
    expectColor(at(128, 128), rgb('#8C1C2B'));
  });

  it('puts ink behind a white logo, so it can be seen', async () => {
    const { at } = await made(await logo('#FFFFFF', CLEAR).png().toBuffer());
    expectColor(at(2, 2), rgb(colors.ink));
    expectColor(at(128, 128), [255, 255, 255]);
  });

  it("fills up a wide logo with its own background's color", async () => {
    const wide = await logo('#F6E7C8', '#0B5FA5', 600, 200).jpeg({ quality: 95 }).toBuffer();
    const { metadata, at } = await made(wide);
    expect(metadata).toMatchObject({ width: 256, height: 256 });
    expectColor(at(128, 4), rgb('#0B5FA5'));
  });

  it('keeps nothing of the file but its picture', async () => {
    const tagged = await logo('#8C1C2B', '#FFFFFF')
      .withExif({ IFD0: { Copyright: 'Example Person' } })
      .jpeg()
      .toBuffer();
    expect((await sharp(tagged).metadata()).exif).toBeDefined();
    expect((await made(tagged)).metadata.exif).toBeUndefined();
  });

  it('refuses what is no picture, a picture it does not open, and a tiny one', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"/>';
    for (const bytes of [Buffer.from('not a picture'), Buffer.from(svg), new Uint8Array(0)]) {
      await expect(makeLogo(bytes)).resolves.toEqual({ ok: false, error: 'not_an_image' });
    }
    const huge = await logo('#8C1C2B', '#FFFFFF', 3000, 3000).png().toBuffer();
    await expect(makeLogo(huge)).resolves.toEqual({ ok: false, error: 'not_an_image' });
    const tiny = await logo('#8C1C2B', CLEAR, 64, 64).png().toBuffer();
    await expect(makeLogo(tiny)).resolves.toEqual({ ok: false, error: 'too_small' });
  });
});

describe('storing a logo', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    env.SUPABASE_SECRET_KEY = 'sb_secret_test';
    fetchMock.mockImplementation(() => Promise.resolve(new Response('{}')));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });
  const PICTURE = Buffer.from('webp');

  it("stores it in a folder of its own, with the secret key in Supabase's own header only", async () => {
    const path = await storeLogo(RESTAURANT, PICTURE);
    expect(path).toMatch(new RegExp(`^${RESTAURANT}/logo/[0-9a-f-]{36}$`));
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`http://127.0.0.1:3199/storage/v1/object/restaurant-media/${path}/logo.webp`);
    const headers = new Headers(init?.headers);
    expect(headers.get('apikey')).toBe('sb_secret_test');
    expect(headers.get('authorization')).toBeNull();
    expect(headers.get('content-type')).toBe('image/webp');
    await expect(storeLogo(RESTAURANT, PICTURE)).resolves.not.toBe(path);
  });

  it('fails without saying more than a status', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"secret":"detail"}', { status: 403 }));
    await expect(storeLogo(RESTAURANT, PICTURE)).rejects.toThrow('Storage answered 403 (POST)');
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(storeLogo(RESTAURANT, PICTURE)).rejects.toBeInstanceOf(MediaStoreError);
    env.SUPABASE_SECRET_KEY = undefined;
    fetchMock.mockClear();
    await expect(storeLogo(RESTAURANT, PICTURE)).rejects.toBeInstanceOf(MediaStoreError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deletes only a logo of the restaurant's own that these pages stored", async () => {
    await deleteLogo(RESTAURANT, null);
    await deleteLogo(RESTAURANT, 'seed/bella-casa/logo');
    await deleteLogo(RESTAURANT, '8b9c0d1e-2f3a-4b4c-9d5e-6f7a8b9c0d1f/logo/x');
    expect(fetchMock).not.toHaveBeenCalled();
    await deleteLogo(RESTAURANT, `${RESTAURANT}/logo/old`);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('DELETE');
  });
});

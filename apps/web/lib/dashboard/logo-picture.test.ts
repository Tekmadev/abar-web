import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOGO_MAX_BYTES } from './logo-limits';
import { drawLogo, storedLogoColor } from './logo-picture';

/** jsdom draws nothing: these play the picture, the canvas and what is on it. */
const picture = { width: 800, height: 400, opens: true };
let pixel: [number, number, number, number] = [140, 28, 43, 255];
let sizes: [number, number][] = [];
let pngBytes = (_longest: number) => 1000;

const revoke = vi.fn<(address: string) => void>();

class FakeImage {
  src = '';
  crossOrigin: string | null = null;
  get naturalWidth() {
    return picture.width;
  }
  get naturalHeight() {
    return picture.height;
  }
  decode() {
    return picture.opens ? Promise.resolve() : Promise.reject(new Error('no picture'));
  }
}

beforeEach(() => {
  Object.assign(picture, { width: 800, height: 400, opens: true });
  pixel = [140, 28, 43, 255];
  sizes = [];
  pngBytes = () => 1000;
  vi.stubGlobal('Image', FakeImage);
  URL.createObjectURL = vi.fn(() => 'blob:logo');
  URL.revokeObjectURL = revoke;
  const context = {
    drawImage: vi.fn(),
    getImageData: (_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(Array.from({ length: width * height }, () => pixel).flat()),
    }),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done: BlobCallback,
  ) {
    sizes.push([this.width, this.height]);
    done(new Blob(['x'.repeat(pngBytes(Math.max(this.width, this.height)))]));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const file = (type = 'image/png') => new Blob(['logo'], { type });

describe('drawLogo', () => {
  it('draws the logo small enough to send, and finds its color', async () => {
    const drawn = await drawLogo(file());
    expect(drawn).toMatchObject({ ok: true, color: '#8C1C2B' });
    expect(sizes).toEqual([[512, 256]]);
    expect(revoke).toHaveBeenCalledWith('blob:logo');
  });

  it('says when a logo has no color of its own', async () => {
    pixel = [253, 253, 252, 255];
    await expect(drawLogo(file())).resolves.toMatchObject({ ok: true, color: null });
  });

  it('draws an SVG large, whatever size it says it is', async () => {
    Object.assign(picture, { width: 24, height: 24 });
    await expect(drawLogo(file('image/svg+xml'))).resolves.toMatchObject({ ok: true });
    expect(sizes).toEqual([[512, 512]]);
    sizes = [];
    // Firefox gives an SVG without a size none at all.
    Object.assign(picture, { width: 0, height: 0 });
    await expect(drawLogo(file('image/svg+xml'))).resolves.toMatchObject({ ok: true });
    expect(sizes).toEqual([[512, 512]]);
  });

  it('refuses a picture too small to be sharp, and a file that is none', async () => {
    Object.assign(picture, { width: 64, height: 64 });
    await expect(drawLogo(file())).resolves.toEqual({ ok: false, error: 'too_small' });
    picture.opens = false;
    await expect(drawLogo(file())).resolves.toEqual({ ok: false, error: 'not_an_image' });
  });

  it('draws it smaller when the file would be too large to send', async () => {
    pngBytes = (longest) => (longest > 256 ? LOGO_MAX_BYTES + 1 : 1000);
    await expect(drawLogo(file())).resolves.toMatchObject({ ok: true });
    expect(sizes).toEqual([
      [512, 256],
      [384, 192],
      [256, 128],
    ]);
    pngBytes = () => LOGO_MAX_BYTES + 1;
    await expect(drawLogo(file())).resolves.toEqual({ ok: false, error: 'not_an_image' });
  });
});

describe('storedLogoColor', () => {
  it('reads the color of a stored logo, or none when it does not load', async () => {
    await expect(storedLogoColor('https://example.test/logo.webp')).resolves.toBe('#8C1C2B');
    picture.opens = false;
    await expect(storedLogoColor('https://example.test/logo.webp')).resolves.toBeNull();
  });
});

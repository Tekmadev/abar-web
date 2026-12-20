import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { areaOf, CENTERED } from './photo-crop';
import { PHOTO_MAX_BYTES } from './photo-limits';
import { closePhoto, cutPhoto, type OpenPhoto, openPhoto } from './photo-picture';

/** jsdom draws nothing: these play the picture and the canvas. */
const picture = { width: 3000, height: 4000, opens: true };
let sizes: [number, number][] = [];
let bytesAt = (_quality: number) => 1000;
const drawImage = vi.fn();
const fillRect = vi.fn();
const revoke = vi.fn<(address: string) => void>();

class FakeImage {
  src = '';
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
  Object.assign(picture, { width: 3000, height: 4000, opens: true });
  sizes = [];
  bytesAt = () => 1000;
  vi.stubGlobal('Image', FakeImage);
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = revoke;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
    fillRect,
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done: BlobCallback,
    type?: string,
    quality = 1,
  ) {
    sizes.push([this.width, this.height]);
    done(new Blob(['x'.repeat(bytesAt(quality))], { type }));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function opened(): Promise<OpenPhoto> {
  const result = await openPhoto(new Blob(['photo']));
  if (!result.ok) throw new Error(result.error);
  return result.photo;
}

describe('a photo from the device', () => {
  it('opens to be placed, and is given back after', async () => {
    const photo = await opened();
    expect(photo).toMatchObject({ width: 3000, height: 4000, address: 'blob:photo' });
    expect(revoke).not.toHaveBeenCalled();
    closePhoto(photo);
    expect(revoke).toHaveBeenCalledWith('blob:photo');
  });

  it('is refused when it is none, or would look blurred', async () => {
    Object.assign(picture, { width: 1600, height: 400 });
    await expect(openPhoto(new Blob(['small']))).resolves.toEqual({
      ok: false,
      error: 'too_small',
    });
    picture.opens = false;
    await expect(openPhoto(new Blob(['text']))).resolves.toEqual({
      ok: false,
      error: 'not_an_image',
    });
    expect(revoke).toHaveBeenCalledTimes(2);
  });

  it('is cut to what is in the frame, at the size guests get', async () => {
    const photo = await opened();
    const cut = await cutPhoto(photo, areaOf(photo, CENTERED));
    expect(cut?.type).toBe('image/jpeg');
    expect(sizes).toEqual([[1200, 900]]);
    expect(drawImage).toHaveBeenCalledWith(photo.image, 0, 875, 3000, 2250, 0, 0, 1200, 900);
    // White is under it: what is clear in a PNG would be black in a JPEG.
    expect(fillRect).toHaveBeenCalledWith(0, 0, 1200, 900);
  });

  it('is never drawn larger than it is', async () => {
    Object.assign(picture, { width: 800, height: 600 });
    const photo = await opened();
    await cutPhoto(photo, areaOf(photo, CENTERED));
    expect(sizes).toEqual([[800, 600]]);
  });

  it('gets smaller until it can be sent', async () => {
    const photo = await opened();
    const area = areaOf(photo, CENTERED);
    bytesAt = (quality) => (quality > 0.7 ? PHOTO_MAX_BYTES + 1 : 1000);
    expect((await cutPhoto(photo, area))?.size).toBe(1000);
    expect(sizes).toHaveLength(3);
    bytesAt = () => PHOTO_MAX_BYTES + 1;
    await expect(cutPhoto(photo, area)).resolves.toBeNull();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await expect(cutPhoto(photo, area)).resolves.toBeNull();
  });
});

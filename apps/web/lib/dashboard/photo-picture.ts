import { MEDIA_SIZES } from '@tekmadev/abar-shared/rules';
import { colors } from '@tekmadev/abar-shared/tokens';

import { type Area, type Size, widestArea } from './photo-crop';
import { PHOTO_MAX_BYTES, PHOTO_MIN_WIDTH } from './photo-limits';

/**
 * A dish's photo in the owner's browser: opened to be placed in its frame, and cut to the part
 * guests see, so a photo of many megabytes is sent as a small one.
 */

export interface OpenPhoto extends Size {
  readonly image: HTMLImageElement;
  /** The file as an address to draw it from. Whoever opened the photo gives it back (`close`). */
  readonly address: string;
}
export type OpenedPhoto =
  { ok: true; photo: OpenPhoto } | { ok: false; error: 'not_an_image' | 'too_small' };

/** From the best down, until the picture is small enough to send. */
const QUALITIES = [0.9, 0.8, 0.65];

export async function openPhoto(file: Blob): Promise<OpenedPhoto> {
  const address = URL.createObjectURL(file);
  const image = new Image();
  image.src = address;
  let error: 'not_an_image' | 'too_small' = 'not_an_image';
  try {
    await image.decode();
    const size = { width: image.naturalWidth, height: image.naturalHeight };
    if (widestArea(size) >= PHOTO_MIN_WIDTH)
      return { ok: true, photo: { ...size, image, address } };
    error = 'too_small';
  } catch {
    // Not a picture this browser can show.
  }
  URL.revokeObjectURL(address);
  return { ok: false, error };
}

export const closePhoto = ({ address }: OpenPhoto) => {
  URL.revokeObjectURL(address);
};

/** The part of the photo in the frame, as the JPEG to send. Null when the browser cannot. */
export async function cutPhoto({ image }: OpenPhoto, area: Area): Promise<Blob | null> {
  const { width, height } = MEDIA_SIZES.sheet;
  const scale = Math.min(1, width / area.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(area.width * scale);
  canvas.height = Math.round((canvas.width * height) / width);
  const context = canvas.getContext('2d');
  if (context === null) return null;
  // A JPEG cannot be see-through: what is clear in a PNG would turn black.
  context.fillStyle = colors.surface;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  const { left, top } = area;
  context.drawImage(image, left, top, area.width, area.height, 0, 0, canvas.width, canvas.height);
  for (const quality of QUALITIES) {
    const picture = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', quality);
    });
    if (picture !== null && picture.size <= PHOTO_MAX_BYTES) return picture;
  }
  return null;
}

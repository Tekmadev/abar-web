import { logoColors } from '@tekmadev/abar-shared/theme';

import { LOGO_MAX_BYTES, LOGO_MIN_SIDE, LOGO_UPLOAD_SIDE } from './logo-limits';

/**
 * The logo in the owner's browser: drawn on a canvas to make the picture that is sent, and to
 * read its colors. An SVG is only ever opened here, as a picture, so nothing in one can run.
 */

export type DrawnLogo =
  | { ok: true; picture: Blob; color: string | null }
  | { ok: false; error: 'not_an_image' | 'too_small' };

/** Plenty to tell a logo's colors by. */
const COLOR_SIDE = 128;

function draw(image: HTMLImageElement, width: number, height: number, longest: number) {
  const scale = Math.min(1, longest / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) throw new Error('No canvas');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

/** The logo's brand color. Null when it is white, grey or black. */
function colorOf(image: HTMLImageElement, width: number, height: number): string | null {
  const { canvas, context } = draw(image, width, height, COLOR_SIDE);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return logoColors(data, 1)[0]?.color ?? null;
}

const toPng = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png');
  });

/** Opens the file chosen, and makes the picture to send. */
export async function drawLogo(file: Blob): Promise<DrawnLogo> {
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = address;
    await image.decode();
    // An SVG may have no size of its own, and can be drawn at any.
    const drawing = file.type === 'image/svg+xml' || image.naturalWidth === 0;
    const natural = { width: image.naturalWidth || 1, height: image.naturalHeight || 1 };
    const up = drawing ? LOGO_UPLOAD_SIDE / Math.max(natural.width, natural.height) : 1;
    const width = natural.width * up;
    const height = natural.height * up;
    if (Math.max(width, height) < LOGO_MIN_SIDE) return { ok: false, error: 'too_small' };
    for (const longest of [LOGO_UPLOAD_SIDE, 384, 256]) {
      const picture = await toPng(draw(image, width, height, longest).canvas);
      if (picture !== null && picture.size <= LOGO_MAX_BYTES) {
        return { ok: true, picture, color: colorOf(image, width, height) };
      }
    }
    return { ok: false, error: 'not_an_image' };
  } catch {
    return { ok: false, error: 'not_an_image' };
  } finally {
    URL.revokeObjectURL(address);
  }
}

/** The color of a logo that is already stored, or null when it has none or cannot be read. */
export async function storedLogoColor(address: string): Promise<string | null> {
  try {
    const image = new Image();
    // Storage lets any site read its public pictures, which a canvas needs.
    image.crossOrigin = 'anonymous';
    image.src = address;
    await image.decode();
    return colorOf(image, image.naturalWidth, image.naturalHeight);
  } catch {
    return null;
  }
}

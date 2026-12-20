import { MEDIA_SIZES } from '@tekmadev/abar-shared/rules';

import { PHOTO_MIN_WIDTH } from './photo-limits';

/**
 * Which part of a photo guests see. Menus show dishes 4 by 3 and phones take them upright, so the
 * owner moves and zooms the photo in a 4 by 3 frame (components/dashboard/photo-place-modal.tsx).
 */

export interface Size {
  readonly width: number;
  readonly height: number;
}
/** How the photo lies in the frame: how close, and which point of it (0 to 1) is in the middle. */
export interface Placing {
  readonly zoom: number;
  readonly x: number;
  readonly y: number;
}
/** The part of the photo in the frame, in the photo's own pixels. */
export interface Area extends Size {
  readonly left: number;
  readonly top: number;
}

const RATIO = MEDIA_SIZES.sheet.width / MEDIA_SIZES.sheet.height;
const MAX_ZOOM = 4;
/** One press of "Zoom in". */
export const ZOOM_STEP = 1.25;

export const CENTERED: Placing = { zoom: 1, x: 0.5, y: 0.5 };

/** The width of the largest 4 by 3 part a photo has. */
export const widestArea = ({ width, height }: Size) => Math.min(width, height * RATIO);

/** As close as the photo can come and still be sharp enough. */
export const closestZoom = (photo: Size) =>
  Math.max(1, Math.min(MAX_ZOOM, widestArea(photo) / PHOTO_MIN_WIDTH));

const between = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** The nearest placing that leaves no edge of the frame empty. */
function inside(photo: Size, { zoom, x, y }: Placing): Placing {
  const near = between(zoom, 1, closestZoom(photo));
  const width = widestArea(photo) / near;
  const halfX = width / photo.width / 2;
  const halfY = width / RATIO / photo.height / 2;
  return { zoom: near, x: between(x, halfX, 1 - halfX), y: between(y, halfY, 1 - halfY) };
}

export function areaOf(photo: Size, placing: Placing): Area {
  const { zoom, x, y } = inside(photo, placing);
  const width = widestArea(photo) / zoom;
  const height = width / RATIO;
  return { left: x * photo.width - width / 2, top: y * photo.height - height / 2, width, height };
}

/** Moves the photo with the finger: `right` and `down` in widths and heights of the frame. */
export function movePhoto(photo: Size, placing: Placing, right: number, down: number): Placing {
  const { width, height } = areaOf(photo, placing);
  return inside(photo, {
    zoom: placing.zoom,
    x: placing.x - (right * width) / photo.width,
    y: placing.y - (down * height) / photo.height,
  });
}

/** Comes `times` as close (or goes back, under 1), around the middle of the frame. */
export const zoomPhoto = (photo: Size, placing: Placing, times: number): Placing =>
  inside(photo, { ...placing, zoom: placing.zoom * times });

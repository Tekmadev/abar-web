import { describe, expect, it } from 'vitest';

import {
  areaOf,
  CENTERED,
  closestZoom,
  movePhoto,
  type Placing,
  ZOOM_STEP,
  zoomPhoto,
} from './photo-crop';

const UPRIGHT = { width: 3000, height: 4000 };
const WIDE = { width: 4000, height: 1500 };

describe('placing a photo', () => {
  it('starts with the largest 4 by 3 part, from the middle', () => {
    expect(areaOf(UPRIGHT, CENTERED)).toEqual({ left: 0, top: 875, width: 3000, height: 2250 });
    expect(areaOf(WIDE, CENTERED)).toEqual({ left: 1000, top: 0, width: 2000, height: 1500 });
  });

  it('follows the finger, and stops at the edge of the photo', () => {
    // Down by half the frame: what was above it comes into view.
    const down = movePhoto(UPRIGHT, CENTERED, 0, 0.25);
    expect(areaOf(UPRIGHT, down)).toMatchObject({ left: 0, top: 875 - 562.5 });
    const top = movePhoto(UPRIGHT, CENTERED, 5, 5);
    expect(areaOf(UPRIGHT, top)).toMatchObject({ left: 0, top: 0 });
    // Past the edge is not remembered: the next move back shows at once.
    expect(areaOf(UPRIGHT, movePhoto(UPRIGHT, top, 0, -0.1)).top).toBeCloseTo(225);
    const end = areaOf(WIDE, movePhoto(WIDE, CENTERED, -5, 0));
    expect(end.left + end.width).toBeCloseTo(WIDE.width);
  });

  it('comes closer around the middle of the frame, while it stays sharp', () => {
    const closer = zoomPhoto(UPRIGHT, CENTERED, ZOOM_STEP);
    expect(closer.zoom).toBeCloseTo(1.25);
    expect(areaOf(UPRIGHT, closer)).toMatchObject({ left: 300, width: 2400, height: 1800 });
    let closest: Placing = CENTERED;
    for (let press = 0; press < 20; press += 1) closest = zoomPhoto(UPRIGHT, closest, ZOOM_STEP);
    expect(closest.zoom).toBe(closestZoom(UPRIGHT));
    expect(zoomPhoto(UPRIGHT, CENTERED, 1 / ZOOM_STEP)).toEqual(CENTERED);
  });

  it('fills the frame again when it goes back out near an edge', () => {
    const corner = movePhoto(UPRIGHT, { zoom: 4, x: 0.5, y: 0.5 }, 9, 9);
    expect(areaOf(UPRIGHT, corner)).toMatchObject({ left: 0, top: 0, width: 750 });
    const out = areaOf(UPRIGHT, { ...corner, zoom: 1 });
    expect(out).toMatchObject({ left: 0, top: 0, width: 3000 });
  });

  it('lets a photo that is just large enough be moved, not zoomed', () => {
    expect(closestZoom({ width: 600, height: 900 })).toBe(1);
    expect(closestZoom({ width: 1200, height: 900 })).toBe(2);
    expect(closestZoom(UPRIGHT)).toBe(4);
  });
});

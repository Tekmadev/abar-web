/**
 * The opening-soon page's pictures (public/launch), made by scripts/export-launch-pictures.mjs.
 * Each is stored in the widths below, as AVIF and as WebP. Width and height are the shape, so the
 * browser keeps the space before the picture arrives. They were generated, so nobody in them is a
 * real person and no restaurant is a customer (docs/DESIGN.md, "The opening-soon page").
 */
export interface LaunchPictureAsset {
  width: number;
  height: number;
  widths: readonly number[];
}

export const LAUNCH_PICTURES = {
  /** The Abar mark as a real table from above: red, set for six, seven yellow stools, one red. */
  table: { width: 1, height: 1, widths: [900, 1400, 1800] },
  /** A guest scans the card on their table. */
  scan: { width: 4, height: 3, widths: [480, 900, 1400] },
  /** The gift, on their next visit. */
  dessert: { width: 4, height: 5, widths: [480, 900, 1400] },
  /** An owner among guests they know. */
  owner: { width: 5, height: 4, widths: [480, 900, 1600] },
} as const satisfies Record<string, LaunchPictureAsset>;

export type LaunchPictureName = keyof typeof LAUNCH_PICTURES;

export function launchPictureSrcSet(name: LaunchPictureName, type: 'avif' | 'webp'): string {
  return LAUNCH_PICTURES[name].widths
    .map((width) => `/launch/${name}-${String(width)}.${type} ${String(width)}w`)
    .join(', ');
}

/**
 * Elevation (design brief section 5.5): mostly flat with a 1 px `line` border,
 * and one soft shadow level for floating elements (cart bar, bottom sheets).
 * Shadows are plain layers so web (box-shadow) and React Native (boxShadow) can both use them.
 */
export interface ShadowLayer {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly blur: number;
  readonly spread: number;
  /** 6-digit hex. */
  readonly color: string;
  /** 0 to 1. */
  readonly opacity: number;
}

export const elevation = {
  /** Cards and inputs: no shadow, a 1 px line border instead. */
  flat: [],
  /** Floating elements: cart bar, toasts, menus. */
  float: [
    { offsetX: 0, offsetY: 8, blur: 24, spread: 0, color: '#1F1B16', opacity: 0.12 },
    { offsetX: 0, offsetY: 1, blur: 3, spread: 0, color: '#1F1B16', opacity: 0.06 },
  ],
  /** Bottom sheets (shadow cast upward). */
  sheet: [{ offsetX: 0, offsetY: -12, blur: 32, spread: 0, color: '#1F1B16', opacity: 0.1 }],
  /** The reward card ("ticket"). */
  rewardCard: [{ offsetX: 0, offsetY: 12, blur: 32, spread: -4, color: '#4D1A0D', opacity: 0.22 }],
} as const satisfies Record<string, readonly ShadowLayer[]>;

export type ElevationToken = keyof typeof elevation;

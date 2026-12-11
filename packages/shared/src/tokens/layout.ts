/** 4 px spacing grid (design brief section 5.5). */
export const spacing = [4, 8, 12, 16, 24, 32] as const;

/** The same scale by name, for readability in code. */
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export type SpaceToken = keyof typeof space;

/** Corner radii in px. 9999 means a full pill. */
export const radius = {
  /** Checkbox squares (the canvas uses a native 24px checkbox). */
  checkbox: 6,
  /** Logo tiles. */
  logo: 10,
  /** Thumbnails inside cards. */
  thumb: 12,
  input: 14,
  card: 16,
  sheet: 24,
  rewardCard: 24,
  button: 9999,
  chip: 9999,
  pill: 9999,
} as const;

export type RadiusToken = keyof typeof radius;

/** Layout constants (design brief sections 4 and 5.5). */
export const layout = {
  /** Side margin on phones. */
  screenMargin: 16,
  /** Minimum touch target, both dimensions. */
  minTouchTarget: 48,
  /** Default button height. */
  buttonHeight: 52,
  /** Large primary button height (main action of a screen). */
  buttonHeightLarge: 56,
  inputHeight: 52,
  chipHeight: 40,
  /** Border width for the flat elevation level. */
  hairline: 1,
  /** Narrowest and widest phone widths the design must hold at. */
  minPhoneWidth: 360,
  maxPhoneWidth: 430,
} as const;

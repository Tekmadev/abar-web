import { colors } from './colors';
import { elevation } from './elevation';
import { layout, radius, space, spacing } from './layout';
import { motion } from './motion';
import { pageStatusColors } from './page';
import { defaultTheme } from './themes';
import { fontFamilies, fontWeights, typography } from './typography';

/**
 * All Abar design tokens as plain values (no CSS strings, no DOM or React Native imports).
 *
 * ```ts
 * import { tokens } from '@tekmadev/abar-shared/tokens';
 * tokens.colors.ink; // '#1F1B16'
 * ```
 */
export const tokens = {
  colors,
  pageStatusColors,
  typography,
  fontFamilies,
  fontWeights,
  spacing,
  space,
  radius,
  layout,
  elevation,
  motion,
  defaultTheme,
} as const;

export type Tokens = typeof tokens;

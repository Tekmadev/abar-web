/**
 * Abar colors (design brief section 5.2 and the "Abar app design" canvas stylesheet): Abar's own
 * screens and Abar's light page. A restaurant changes its five theme colors (`themes.ts`) and,
 * with page colors (`page.ts`), its page and the status colors for that page's scheme.
 *
 * Contrast notes (WCAG 2.x, verified in tokens.test.ts):
 * - ink on bg 15.9:1, muted on bg 5.55:1, muted on surface 5.97:1
 * - white on brand 5.12:1, white on success 5.53:1, white on danger 6.54:1
 * - ink on reward 9.6:1
 */
export const colors = {
  /** App canvas (warm cream). */
  bg: '#FAF6F0',
  /** Cards, sheets, inputs. */
  surface: '#FFFFFF',
  /** Recessed areas inside cards (wells, pressed rows). */
  sunken: '#F3EDE4',
  /** Primary text. */
  ink: '#1F1B16',
  /** Secondary text. */
  muted: '#6B6259',
  /** Dividers and borders. */
  line: '#E9E1D6',

  /** Abar tomato: Abar's own brand color (also the default restaurant primary). */
  brand: '#C93A17',
  brandSoft: '#FBE7E0',
  onBrand: '#FFFFFF',

  /** Add buttons, confirmations, "In stock". */
  success: '#17783F',
  successSoft: '#E3F1E8',
  onSuccess: '#FFFFFF',

  /** Points, reward highlights and deal tags only. Always ink text on it. */
  reward: '#F5B82E',
  rewardSoft: '#FDF1D2',
  onReward: '#1F1B16',

  /** Errors and destructive actions. */
  danger: '#B3261E',
  dangerSoft: '#FBE4E2',
  onDanger: '#FFFFFF',

  /**
   * Focus rings on Abar's light surfaces (bg, surface, sunken). On a themed header,
   * draw the ring in the theme's `onHeader` color instead.
   */
  focus: '#1F1B16',
  /** Modal and sheet backdrop (ink at 48% opacity). */
  scrim: '#1F1B167A',
} as const;

export type ColorToken = keyof typeof colors;

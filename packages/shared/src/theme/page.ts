/**
 * Checks for a restaurant's page colors, and the full set of colors a restaurant page uses.
 * Pure functions, no DOM or React Native imports: both apps and the server use the same rules.
 */
import { abarPage, type PageColors, pageStatusColors, type StatusColors } from '../tokens/page';
import { defaultTheme, type ThemeColors } from '../tokens/themes';
import { CONTRAST_AA_LARGE, CONTRAST_AA_TEXT, contrastRatio } from './contrast';

const PAGE_SURFACES = ['bg', 'surface', 'sunken'] as const;

/** One pair of colors on a page that does not reach its minimum contrast. */
export interface PageColorIssue {
  /** The color in front: a page color, a status color of the page's scheme, or the primary. */
  readonly color: 'ink' | 'muted' | 'success' | 'danger' | 'focus' | 'primary';
  /** What it sits on: a page color or a soft status color of the page's scheme. */
  readonly on:
    'bg' | 'surface' | 'sunken' | 'primarySoft' | 'successSoft' | 'rewardSoft' | 'dangerSoft';
  /** The page color to change: the one in front when it is the page's own, else the one behind. */
  readonly key: 'ink' | 'muted' | 'bg' | 'surface' | 'sunken' | 'primarySoft';
  readonly ratio: number;
  readonly minimum: number;
}

/**
 * Every pair on the page that fails WCAG AA:
 * - `ink` and `muted` on bg, surface, sunken and the page's primarySoft: 4.5:1 (text).
 * - The scheme's success and danger on bg, surface and sunken: 4.5:1 ("In stock", errors).
 * - `ink` on the scheme's soft status colors: 4.5:1 (reward card, tags).
 * - The scheme's focus ring on bg, surface and sunken: 3:1.
 * - With `primary`, the restaurant's primary on bg and surface: 3:1 (buttons against the page).
 * Empty when the page is fine. A dark page with a light scheme (or the other way round) fails
 * here, because its status colors no longer read on it.
 */
export function pageColorIssues(page: PageColors, primary?: string): PageColorIssue[] {
  const status = pageStatusColors[page.scheme];
  const issues: PageColorIssue[] = [];
  const check = (
    color: PageColorIssue['color'],
    foreground: string,
    on: PageColorIssue['on'],
    background: string,
    key: PageColorIssue['key'],
    minimum: number,
  ) => {
    const ratio = contrastRatio(foreground, background);
    if (ratio < minimum) {
      issues.push({ color, on, key, ratio, minimum });
    }
  };

  for (const text of ['ink', 'muted'] as const) {
    for (const on of [...PAGE_SURFACES, 'primarySoft'] as const) {
      check(text, page[text], on, page[on], text, CONTRAST_AA_TEXT);
    }
  }
  for (const color of ['success', 'danger'] as const) {
    for (const on of PAGE_SURFACES) {
      check(color, status[color], on, page[on], on, CONTRAST_AA_TEXT);
    }
  }
  for (const on of ['successSoft', 'rewardSoft', 'dangerSoft'] as const) {
    check('ink', page.ink, on, status[on], 'ink', CONTRAST_AA_TEXT);
  }
  for (const on of PAGE_SURFACES) {
    check('focus', status.focus, on, page[on], on, CONTRAST_AA_LARGE);
  }
  if (primary !== undefined) {
    for (const on of ['bg', 'surface'] as const) {
      check('primary', primary, on, page[on], on, CONTRAST_AA_LARGE);
    }
  }
  return issues;
}

/** Every color a restaurant page uses: its theme, its page and its scheme's status colors. */
export type RestaurantPageColors = ThemeColors & PageColors & StatusColors;

/**
 * The colors to draw a restaurant's page with. `page` applies only when it passes
 * `pageColorIssues` with the theme's primary; otherwise, and when there is none, the page is
 * Abar's light page with the theme's `primarySoft`. A missing theme is Abar's default theme.
 */
export function restaurantPageColors(
  theme: ThemeColors | null | undefined,
  page: PageColors | null | undefined,
): RestaurantPageColors {
  const colors = theme ?? defaultTheme;
  const usable = page && pageColorIssues(page, colors.primary).length === 0 ? page : null;
  const resolved = usable ?? abarPage(colors.primarySoft);
  return { ...colors, ...resolved, ...pageStatusColors[resolved.scheme] };
}

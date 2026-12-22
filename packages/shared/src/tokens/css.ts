import { hoverFill } from '../theme/contrast';
import { colors } from './colors';
import { elevation, type ShadowLayer } from './elevation';
import { layout, radius } from './layout';
import { motion } from './motion';
import {
  abarPage,
  PAGE_COLOR_KEYS,
  type PageColors,
  pageStatusColors,
  STATUS_COLOR_KEYS,
} from './page';
import {
  defaultTheme,
  DEMO_THEME_IDS,
  demoThemes,
  THEME_COLOR_KEYS,
  type ThemeColors,
} from './themes';
import { typography } from './typography';

/** Every CSS custom property Abar defines starts with this prefix. */
export const CSS_VAR_PREFIX = '--abar-';

/** `primarySoft` -> `primary-soft` */
export function toKebabCase(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/** The CSS custom property name for a token, for example `cssVar('primarySoft')` -> `--abar-primary-soft`. */
export function cssVarName(token: string): `--abar-${string}` {
  return `--abar-${toKebabCase(token)}`;
}

function hexToRgbTriplet(hex: string): string {
  const value = hex.replace('#', '');
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return `${String(r)} ${String(g)} ${String(b)}`;
}

/** `box-shadow` value for a list of shadow layers. */
export function shadowToCss(layers: readonly ShadowLayer[]): string {
  if (layers.length === 0) return 'none';
  return layers
    .map(
      (l) =>
        `${String(l.offsetX)}px ${String(l.offsetY)}px ${String(l.blur)}px ${String(l.spread)}px rgb(${hexToRgbTriplet(l.color)} / ${String(l.opacity)})`,
    )
    .join(', ');
}

/** CSS variables for a restaurant theme, ready for a `style` attribute. */
export function themeToCssVariables(theme: ThemeColors): Record<`--abar-${string}`, string> {
  const vars: Record<`--abar-${string}`, string> = {};
  for (const key of THEME_COLOR_KEYS) {
    vars[cssVarName(key)] = theme[key];
  }
  vars[cssVarName('primaryHover')] = hoverFill(theme.primary, theme.onPrimary);
  return vars;
}

/** The colors under a pointer of the filled buttons that are not the restaurant's own. */
function hoverVariables(
  on: Record<'success' | 'onSuccess' | 'danger' | 'onDanger' | 'ink' | 'surface', string>,
): Record<`--abar-${string}`, string> {
  return {
    [cssVarName('successHover')]: hoverFill(on.success, on.onSuccess),
    [cssVarName('dangerHover')]: hoverFill(on.danger, on.onDanger),
    [cssVarName('inkHover')]: hoverFill(on.ink, on.surface),
  };
}

/**
 * CSS variables for a restaurant's page: its seven page colors (its `primarySoft` replaces the
 * theme's) and the status colors for its scheme. Set `color-scheme` to `page.scheme` on the same
 * element, so form controls and scrollbars match. Check the page with `pageColorIssues` first.
 */
export function pageToCssVariables(page: PageColors): Record<`--abar-${string}`, string> {
  const vars: Record<`--abar-${string}`, string> = {};
  for (const key of PAGE_COLOR_KEYS) {
    vars[cssVarName(key)] = page[key];
  }
  const status = pageStatusColors[page.scheme];
  for (const key of STATUS_COLOR_KEYS) {
    vars[cssVarName(key)] = status[key];
  }
  return Object.assign(vars, hoverVariables({ ...status, ...page }));
}

/** Text follows the size a person sets in their browser (16 px unless they change it). */
function rem(px: number): string {
  return `${String(px / 16)}rem`;
}

/**
 * Controls that hold text, and the column a guest page is on a wide screen: they grow with the
 * text, and never shrink below the design.
 */
const GROWS_WITH_TEXT: ReadonlySet<string> = new Set<keyof typeof layout>([
  'minTouchTarget',
  'buttonHeight',
  'buttonHeightLarge',
  'inputHeight',
  'chipHeight',
  'maxPhoneWidth',
]);

/** All fixed tokens as CSS variables (colors, radii, shadows, motion, type sizes). */
export function tokensToCssVariables(): Record<`--abar-${string}`, string> {
  const vars: Record<`--abar-${string}`, string> = {};
  for (const [name, value] of Object.entries(colors)) {
    vars[cssVarName(name)] = value;
  }
  Object.assign(vars, hoverVariables(colors), themeToCssVariables(defaultTheme));
  for (const [name, value] of Object.entries(radius)) {
    vars[cssVarName(`radius-${name}`)] = `${String(value)}px`;
  }
  for (const [name, layers] of Object.entries(elevation)) {
    vars[cssVarName(`shadow-${name}`)] = shadowToCss(layers);
  }
  for (const [name, ms] of Object.entries(motion.duration)) {
    vars[cssVarName(`duration-${name}`)] = `${String(ms)}ms`;
  }
  for (const [name, points] of Object.entries(motion.easing)) {
    vars[cssVarName(`ease-${name}`)] = `cubic-bezier(${points.join(', ')})`;
  }
  for (const [name, style] of Object.entries(typography)) {
    vars[cssVarName(`text-${name}-size`)] = rem(style.fontSize);
    vars[cssVarName(`text-${name}-line-height`)] = rem(style.lineHeight);
    vars[cssVarName(`text-${name}-weight`)] = String(style.fontWeight);
    vars[cssVarName(`text-${name}-tracking`)] = rem(style.letterSpacing);
  }
  for (const [name, value] of Object.entries(layout)) {
    const px = `${String(value)}px`;
    vars[cssVarName(name)] = GROWS_WITH_TEXT.has(name) ? `max(${px}, ${rem(value)})` : px;
  }
  return vars;
}

function block(selector: string, vars: Record<string, string>): string {
  const body = Object.entries(vars)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n');
  return `${selector} {\n${body}\n}\n`;
}

/**
 * The `tokens.css` file shipped in the package: fixed tokens on `:root`, plus one
 * `[data-abar-theme="<id>"]` block per demo theme. Each block sets its whole page (its own page
 * colors, or Abar's light page), so a theme shown inside another theme's page keeps its own.
 */
export function buildTokensCss(): string {
  const header = '/* @tekmadev/abar-shared tokens. Generated from src/tokens: do not edit. */\n';
  const root = block(':root', tokensToCssVariables());
  const themes = DEMO_THEME_IDS.map((id) => {
    const { colors: themeColors, page = abarPage(themeColors.primarySoft) } = demoThemes[id];
    return block(`[data-abar-theme='${id}']`, {
      'color-scheme': page.scheme,
      ...themeToCssVariables(themeColors),
      ...pageToCssVariables(page),
    });
  }).join('\n');
  return `${header}${root}\n${themes}`;
}

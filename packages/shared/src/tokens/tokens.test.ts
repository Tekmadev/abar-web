import { describe, expect, it } from 'vitest';

import { contrastRatio, hoverFill, isHexColor } from '../theme/contrast';
import { pageColorIssues } from '../theme/page';
import {
  abarPage,
  buildTokensCss,
  colors,
  cssVarName,
  defaultTheme,
  DEMO_THEME_IDS,
  demoThemes,
  elevation,
  layout,
  motion,
  PAGE_COLOR_KEYS,
  PAGE_SCHEMES,
  pageStatusColors,
  pageToCssVariables,
  radius,
  shadowToCss,
  space,
  spacing,
  STATUS_COLOR_KEYS,
  THEME_COLOR_KEYS,
  themeToCssVariables,
  toKebabCase,
  tokens,
  tokensToCssVariables,
  typography,
} from './index';

describe('colors', () => {
  it('are all valid hex values', () => {
    for (const [name, value] of Object.entries(colors)) {
      expect(isHexColor(value), name).toBe(true);
    }
  });

  it.each([
    ['ink', 'bg', 4.5],
    ['ink', 'surface', 4.5],
    ['ink', 'sunken', 4.5],
    ['muted', 'bg', 4.5],
    ['muted', 'surface', 4.5],
    ['onBrand', 'brand', 4.5],
    ['brand', 'bg', 4.5],
    ['onSuccess', 'success', 4.5],
    ['success', 'successSoft', 4.5],
    ['onReward', 'reward', 4.5],
    ['ink', 'rewardSoft', 4.5],
    ['onDanger', 'danger', 4.5],
    ['danger', 'dangerSoft', 4.5],
    ['ink', 'brandSoft', 4.5],
    ['focus', 'bg', 3],
    ['focus', 'surface', 3],
  ] as const)('%s on %s passes %s:1', (fg, bg, min) => {
    expect(contrastRatio(colors[fg], colors[bg])).toBeGreaterThanOrEqual(min);
  });
});

describe('restaurant themes', () => {
  it('the default theme is Abar tomato', () => {
    expect(defaultTheme.primary).toBe(colors.brand);
    expect(demoThemes.abar.colors).toEqual(defaultTheme);
  });

  it('has the six canvas themes', () => {
    expect(DEMO_THEME_IDS).toEqual(['abar', 'bella-casa', 'verde', 'harbour', 'noir', 'petal']);
    for (const id of DEMO_THEME_IDS) {
      expect(demoThemes[id].id).toBe(id);
    }
  });

  describe.each(DEMO_THEME_IDS)('%s', (id) => {
    const theme = demoThemes[id].colors;

    it('has only valid hex colors', () => {
      for (const key of THEME_COLOR_KEYS) {
        expect(isHexColor(theme[key]), key).toBe(true);
      }
    });

    it('onPrimary on primary passes 4.5:1', () => {
      expect(contrastRatio(theme.onPrimary, theme.primary)).toBeGreaterThanOrEqual(4.5);
    });

    it('onHeader on headerBg passes 4.5:1', () => {
      expect(contrastRatio(theme.onHeader, theme.headerBg)).toBeGreaterThanOrEqual(4.5);
    });

    it('ink on primarySoft passes 4.5:1', () => {
      expect(contrastRatio(colors.ink, theme.primarySoft)).toBeGreaterThanOrEqual(4.5);
    });

    it('onPrimary is white or ink', () => {
      expect([colors.surface, colors.ink]).toContain(theme.onPrimary);
    });
  });
});

describe('page colors', () => {
  it("the light status colors are Abar's own", () => {
    for (const key of STATUS_COLOR_KEYS) {
      expect(pageStatusColors.light[key], key).toBe(colors[key]);
    }
  });

  describe.each(PAGE_SCHEMES)('the %s status colors', (scheme) => {
    const status = pageStatusColors[scheme];

    it('are valid hex values', () => {
      for (const key of STATUS_COLOR_KEYS) {
        expect(isHexColor(status[key]), key).toBe(true);
      }
    });

    it.each([
      ['onSuccess', 'success'],
      ['success', 'successSoft'],
      ['onReward', 'reward'],
      ['onDanger', 'danger'],
      ['danger', 'dangerSoft'],
    ] as const)('%s on %s passes 4.5:1', (fg, bg) => {
      expect(contrastRatio(status[fg], status[bg])).toBeGreaterThanOrEqual(4.5);
    });
  });

  it("Abar's light page passes every page check, with each demo theme", () => {
    for (const id of DEMO_THEME_IDS) {
      const theme = demoThemes[id].colors;
      expect(pageColorIssues(abarPage(theme.primarySoft)), id).toEqual([]);
    }
  });

  it('every demo page passes every check with its own primary', () => {
    const withPages = DEMO_THEME_IDS.filter((id) => demoThemes[id].page);
    expect(withPages).toEqual(['noir']);
    for (const id of withPages) {
      const { colors: theme, page } = demoThemes[id];
      expect(page && pageColorIssues(page, theme.primary), id).toEqual([]);
    }
  });

  it("maps a page to its seven colors and its scheme's status colors", () => {
    const page = demoThemes.noir.page;
    expect(page).toBeDefined();
    if (!page) return;
    const vars = pageToCssVariables(page);
    // The three hover fills: success, danger and ink.
    expect(Object.keys(vars)).toHaveLength(PAGE_COLOR_KEYS.length + STATUS_COLOR_KEYS.length + 3);
    expect(vars['--abar-bg']).toBe('#141210');
    expect(vars['--abar-primary-soft']).toBe('#3A3020');
    expect(vars['--abar-success']).toBe(pageStatusColors.dark.success);
    expect(vars['--abar-focus']).toBe(colors.bg);
    expect(vars['--abar-scrim']).toBe('#000000A3');
  });
});

describe('typography', () => {
  it('never goes below 12 px, and body text is at least 16 px', () => {
    for (const style of Object.values(typography)) {
      expect(style.fontSize).toBeGreaterThanOrEqual(12);
      expect(style.lineHeight).toBeGreaterThan(style.fontSize);
    }
    expect(typography.body.fontSize).toBe(16);
  });

  it('matches the brief type scale', () => {
    const scale = Object.fromEntries(
      (['display', 'h1', 'h2', 'h3', 'body', 'small', 'caption'] as const).map((k) => [
        k,
        `${String(typography[k].fontSize)}/${String(typography[k].lineHeight)}`,
      ]),
    );
    expect(scale).toEqual({
      display: '32/38',
      h1: '26/32',
      h2: '20/26',
      h3: '17/22',
      body: '16/24',
      small: '14/20',
      caption: '12/16',
    });
  });

  it('uses only weights the font families load', () => {
    for (const style of Object.values(typography)) {
      const family = tokens.fontFamilies[style.fontFamily];
      expect(family.weights as readonly number[]).toContain(style.fontWeight);
    }
  });
});

describe('layout tokens', () => {
  it('spacing is the 4 px grid from the brief', () => {
    expect(spacing).toEqual([4, 8, 12, 16, 24, 32]);
    expect(Object.values(space)).toEqual([...spacing]);
    for (const value of spacing) expect(value % 4).toBe(0);
  });

  it('touch targets are at least 48 px', () => {
    expect(layout.minTouchTarget).toBe(48);
    expect(layout.buttonHeight).toBeGreaterThanOrEqual(layout.minTouchTarget);
    expect(layout.inputHeight).toBeGreaterThanOrEqual(layout.minTouchTarget);
  });

  it('radii match the brief', () => {
    expect(radius).toMatchObject({ card: 16, input: 14, sheet: 24, button: 9999, chip: 9999 });
  });

  it('motion durations match the brief', () => {
    expect(motion.duration).toEqual({
      fast: 120,
      base: 220,
      slow: 380,
      celebrateMin: 1200,
      celebrateMax: 1800,
    });
    for (const curve of Object.values(motion.easing)) {
      expect(curve).toHaveLength(4);
    }
  });

  it('shadows use valid colors and opacities', () => {
    for (const layers of Object.values(elevation)) {
      for (const layer of layers) {
        expect(isHexColor(layer.color)).toBe(true);
        expect(layer.opacity).toBeGreaterThan(0);
        expect(layer.opacity).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('CSS output', () => {
  it('converts names to kebab case', () => {
    expect(toKebabCase('primarySoft')).toBe('primary-soft');
    expect(toKebabCase('onHeader')).toBe('on-header');
    expect(toKebabCase('h1')).toBe('h1');
    expect(cssVarName('headerBg')).toBe('--abar-header-bg');
  });

  it('serialises shadows', () => {
    expect(shadowToCss(elevation.flat)).toBe('none');
    expect(shadowToCss(elevation.sheet)).toBe('0px -12px 32px 0px rgb(31 27 22 / 0.1)');
    expect(shadowToCss(elevation.float).split(', ')).toHaveLength(2);
  });

  it('maps a theme to exactly the five theme variables', () => {
    expect(themeToCssVariables(demoThemes.noir.colors)).toEqual({
      '--abar-primary': '#D4AF5A',
      '--abar-on-primary': '#1F1B16',
      '--abar-primary-soft': '#F6EDD6',
      '--abar-header-bg': '#141210',
      '--abar-on-header': '#E9CF8E',
      '--abar-primary-hover': hoverFill('#D4AF5A', '#1F1B16'),
    });
  });

  it.each(DEMO_THEME_IDS)('keeps the words on a button readable under a pointer in %s', (id) => {
    const { onPrimary } = demoThemes[id].colors;
    const { page } = demoThemes[id];
    const status = pageStatusColors[page?.scheme ?? 'light'];
    const vars = {
      ...themeToCssVariables(demoThemes[id].colors),
      ...pageToCssVariables(page ?? abarPage(demoThemes[id].colors.primarySoft)),
    };
    for (const [fill, text] of [
      ['--abar-primary-hover', onPrimary],
      ['--abar-success-hover', status.onSuccess],
      ['--abar-danger-hover', status.onDanger],
    ] as const) {
      expect(contrastRatio(vars[fill] ?? '', text), fill).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('defines every fixed token as a variable', () => {
    const vars = tokensToCssVariables();
    expect(vars['--abar-bg']).toBe('#FAF6F0');
    expect(vars['--abar-primary']).toBe(colors.brand);
    expect(vars['--abar-radius-card']).toBe('16px');
    expect(vars['--abar-duration-base']).toBe('220ms');
    expect(vars['--abar-ease-enter']).toBe('cubic-bezier(0, 0, 0.2, 1)');
    expect(vars['--abar-screen-margin']).toBe('16px');
    for (const value of Object.values(vars)) {
      expect(value).not.toMatch(/undefined|NaN/);
    }
  });

  it('lets text, and the controls around it, grow with the text size set in the browser', () => {
    const vars = tokensToCssVariables();
    expect(vars['--abar-text-body-size']).toBe('1rem');
    expect(vars['--abar-text-body-line-height']).toBe(
      `${String(typography.body.lineHeight / 16)}rem`,
    );
    expect(vars['--abar-min-touch-target']).toBe('max(48px, 3rem)');
    expect(vars['--abar-button-height']).toBe('max(52px, 3.25rem)');
    expect(vars['--abar-max-phone-width']).toBe('max(430px, 26.875rem)');
  });

  it('builds tokens.css with :root and one block per demo theme', () => {
    const css = buildTokensCss();
    expect(css).toContain(':root {');
    for (const id of DEMO_THEME_IDS) {
      expect(css).toContain(`[data-abar-theme='${id}'] {`);
    }
  });

  it('gives every demo theme its whole page and color scheme in tokens.css', () => {
    const blocks = buildTokensCss().split('\n\n');
    const noir = blocks.find((b) => b.startsWith("[data-abar-theme='noir']")) ?? '';
    expect(noir).toContain('  color-scheme: dark;');
    expect(noir).toContain('  --abar-bg: #141210;');
    expect(noir).toContain('  --abar-primary-soft: #3A3020;');
    expect(noir).not.toContain('--abar-primary-soft: #F6EDD6;');
    // A theme without a page sets Abar's light page, so it holds inside a dark one.
    const verde = blocks.find((b) => b.startsWith("[data-abar-theme='verde']")) ?? '';
    expect(verde).toContain('  color-scheme: light;');
    expect(verde).toContain(`  --abar-bg: ${colors.bg};`);
    expect(verde).toContain(`  --abar-primary-soft: ${demoThemes.verde.colors.primarySoft};`);
    expect(verde).toContain(`  --abar-success: ${colors.success};`);
  });
});

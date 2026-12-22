import {
  colors,
  elevation,
  radius,
  THEME_COLOR_KEYS,
  toKebabCase,
  typography,
} from '@tekmadev/abar-shared/tokens';
import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const kebab = (keys: readonly string[]): string[] => keys.map((key) => toKebabCase(key));

/**
 * tailwind-merge has to know Abar's token names, or it cannot tell that `text-h1` (a size)
 * and `text-ink` (a color) do not conflict. The lists come from the shared tokens, so a new
 * token is picked up without touching this file.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      color: [
        ...kebab(Object.keys(colors)),
        ...kebab(THEME_COLOR_KEYS),
        'primary-hover',
        'success-hover',
        'danger-hover',
        'ink-hover',
        'transparent',
        'current',
      ],
      text: kebab(Object.keys(typography)),
      font: ['heading', 'body', 'mono'],
      radius: kebab(Object.keys(radius)).filter((name) => !['button', 'chip'].includes(name)),
      shadow: kebab(Object.keys(elevation)).filter((name) => name !== 'flat'),
      spacing: ['touch', 'button', 'button-lg', 'input', 'chip', 'screen'],
      container: ['phone'],
      ease: ['enter', 'exit', 'move'],
      animate: ['shimmer', 'spin'],
    },
  },
});

/** Joins class names and resolves Tailwind conflicts (the last one wins). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

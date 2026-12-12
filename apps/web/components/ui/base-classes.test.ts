/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { cn } from '@/lib/cn';

import { bannerVariants } from './banner-base';
import { buttonVariants } from './button-variants';
import { controlClasses, fieldClasses } from './field-base';

// The base components (field-base, text-input-base, phone-input-base, button-base, banner-base)
// join classes without tailwind-merge, to keep it out of the lead form's code. That is only
// the same as the kit if their default classes never conflict: tailwind-merge must leave each
// one exactly as it is, or Button and ButtonBase (and the others) would look different.
const variants = ['primary', 'secondary', 'tertiary', 'destructive'] as const;
const sizes = ['sm', 'md', 'lg'] as const;
const tones = ['info', 'success', 'warning', 'danger'] as const;

describe('default classes of the base components', () => {
  it.each([
    ['fieldClasses', fieldClasses],
    ['controlClasses', controlClasses],
  ])('%s has nothing for tailwind-merge to drop', (_name, classes) => {
    expect(cn(classes)).toBe(classes);
  });

  it('every button variant has nothing for tailwind-merge to drop', () => {
    for (const variant of variants)
      for (const size of sizes)
        for (const fullWidth of [true, false]) {
          const classes = buttonVariants({ variant, size, fullWidth });
          expect(cn(classes), `${variant} ${size} ${String(fullWidth)}`).toBe(classes);
        }
  });

  it('every banner tone has nothing for tailwind-merge to drop', () => {
    for (const tone of tones) {
      const classes = bannerVariants({ tone });
      expect(cn(classes), tone).toBe(classes);
    }
  });
});

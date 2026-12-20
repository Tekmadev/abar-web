import { t } from '@tekmadev/abar-shared/copy';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { buttonVariants } from '@/components/ui/button-variants';

import GlobalError from './global-error';

vi.mock('@/lib/fonts', () => ({ fontVariables: 'fonts' }));

it("says what happened, with the kit's button although it does not load the kit", () => {
  const html = renderToStaticMarkup(<GlobalError error={new Error('gone')} retry={vi.fn()} />);
  const page = new DOMParser().parseFromString(html, 'text/html');
  expect(page.querySelector('h1')?.textContent).toBe(t('errors.generic'));
  const button = page.querySelector('button');
  expect(button?.textContent).toBe(t('common.retry'));
  // The kit's classes, without the ones for a disabled button, which this one never is.
  const kit = buttonVariants()
    .split(' ')
    .filter((name) => !/^(?:aria-)?disabled:/.test(name));
  expect([...(button?.classList ?? [])].sort()).toEqual(kit.sort());
});

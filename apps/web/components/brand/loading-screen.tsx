import { t } from '@tekmadev/abar-shared/copy';

import { LOADER, SEAT_IN, SYMBOL } from '@/lib/brand/assets';
import { cn } from '@/lib/cn';

import { BrandAnimation } from './brand-animation';

export interface LoadingScreenProps {
  /**
   * `table`: a guest arrives at a restaurant's menu, mostly from a table's code. Their seat is
   * pulled out and slides in to the table once, large, and holds there until the menu comes.
   * `page` (the default): any other page, with the loader going round.
   */
  scene?: 'table' | 'page';
}

/**
 * Abar's loading screen, for a whole page on its way: a Suspense fallback, gone the moment the
 * page is there. It never holds a page back to finish its animation. The loader waits 300 ms
 * before it shows, so a quick page comes without a flash of it, and after two seconds the word
 * joins it, so a slow connection does not look like a stuck page. Where part of the page is
 * already drawn, use Skeleton for the rest of it.
 */
export function LoadingScreen({ scene = 'page' }: LoadingScreenProps) {
  const table = scene === 'table';
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-bg px-screen">
      <div role="status" className="flex flex-col items-center gap-3">
        <BrandAnimation
          moving={table ? SEAT_IN : LOADER.light}
          still={SYMBOL.light}
          priority
          className={cn(table ? 'size-50 animate-fade-in' : 'size-24 animate-loader-in')}
        />
        <p className="animate-loader-word-in text-small text-muted">{t('a11y.loading')}</p>
      </div>
    </main>
  );
}

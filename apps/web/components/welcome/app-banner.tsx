'use client';

import { X } from 'lucide-react';
import { useState } from 'react';

import { buttonVariants, iconButtonVariants } from '@/components/ui/button-variants';
import { track } from '@/lib/analytics/client';
import { appBannerDismissCookie } from '@/lib/welcome/cookies';

import { type AppSoonText, useAppSoon } from './app-soon';

export interface AppBannerText {
  text: string;
  cta: string;
  dismiss: string;
  soon: AppSoonText;
}

/**
 * A10: the thin "Get the Abar app" bar at the top of the diner's web pages. "Get" opens the
 * "coming soon" sheet while the app is not in the stores; the X hides the bar for 7 days. The
 * page leaves the bar out when its cookie says it was dismissed, so it never flashes back.
 * Strings come as props, so the bar does not bring the copy catalogue with it, and its buttons
 * take the kit's classes (`button-variants.ts`) without the kit's Button, which reads the copy.
 */
export function AppBanner({ text }: { text: AppBannerText }) {
  const [hidden, setHidden] = useState(false);
  const soon = useAppSoon(text.soon);
  if (hidden) return soon.sheet;
  return (
    <>
      <aside className="border-b border-line bg-surface text-ink">
        <div className="mx-auto flex w-full max-w-phone flex-wrap items-center gap-2 py-1 pr-1 pl-screen">
          <p className="min-w-24 flex-1 text-small">{text.text}</p>
          <button
            type="button"
            onClick={() => {
              track('app_banner_opened', { place: 'banner' });
              soon.open();
            }}
            className={buttonVariants({ variant: 'secondary', size: 'sm' })}
          >
            {text.cta}
          </button>
          <button
            type="button"
            aria-label={text.dismiss}
            onClick={() => {
              document.cookie = appBannerDismissCookie(window.location.protocol === 'https:');
              track('app_banner_dismissed', {});
              setHidden(true);
            }}
            className={`${iconButtonVariants({ variant: 'quiet' })} ml-auto`}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      </aside>
      {soon.sheet}
    </>
  );
}

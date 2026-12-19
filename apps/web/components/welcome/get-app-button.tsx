'use client';

import { buttonVariants } from '@/components/ui/button-variants';
import { track } from '@/lib/analytics/client';
import type { AnalyticsEvents } from '@/lib/analytics/events';

import { type AppSoonText, useAppSoon } from './app-soon';

/**
 * "Get the app" as a page's main button. It opens the "coming soon" sheet until the app is in
 * the stores, as the bar at the top of the menu does (app-banner.tsx). Strings come as props,
 * so the page's scripts do without the copy catalogue.
 */
export function GetAppButton({
  place,
  text,
  soon: soonText,
}: {
  place: AnalyticsEvents['app_banner_opened']['place'];
  text: string;
  soon: AppSoonText;
}) {
  const soon = useAppSoon(soonText);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          track('app_banner_opened', { place });
          soon.open();
        }}
        className={buttonVariants({ size: 'lg', fullWidth: true })}
      >
        {text}
      </button>
      {soon.sheet}
    </>
  );
}

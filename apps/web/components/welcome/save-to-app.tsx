'use client';

import { buttonVariants } from '@/components/ui/button-variants';
import { track } from '@/lib/analytics/client';

import { type AppSoonText, useAppSoon } from './app-soon';

/** "Save to the app" on a reward: the "coming soon" sheet until the app is in the stores. */
export function SaveToApp({ label, soon }: { label: string; soon: AppSoonText }) {
  const sheet = useAppSoon(soon);
  return (
    <>
      {/* The kit's button style without its copy catalogue: this page keeps to its budget. */}
      <button
        type="button"
        className={buttonVariants({ variant: 'secondary', size: 'lg', fullWidth: true })}
        onClick={() => {
          track('app_banner_opened', { place: 'reward' });
          sheet.open();
        }}
      >
        {label}
      </button>
      {sheet.sheet}
    </>
  );
}

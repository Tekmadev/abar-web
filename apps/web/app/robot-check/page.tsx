import { t } from '@tekmadev/abar-shared/copy';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { AppRobotCheck } from '@/components/auth/app-robot-check';
import { publicEnv } from '@/lib/env/public';

export const metadata: Metadata = {
  title: t('signIn.robotCheck'),
  robots: { index: false, follow: false },
};

/**
 * The check against robots for the app, which opens this page in a web view before it asks
 * Supabase for a code: Cloudflare's check only runs on a page of a site it knows. Open before
 * launch too (lib/routing/prelaunch.ts). Not there while the check is off.
 */
export default function RobotCheckPage() {
  const siteKey = publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (siteKey === undefined) notFound();
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-phone flex-col items-stretch justify-center gap-4 px-screen py-6"
    >
      <h1 className="text-center text-body text-muted">{t('signIn.robotCheck')}</h1>
      <AppRobotCheck siteKey={siteKey} />
    </main>
  );
}

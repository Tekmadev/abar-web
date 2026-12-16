'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { MonitorOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { AbarLogo } from '@/components/brand/abar-logo';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { forgetScreenAction } from '@/lib/orders-screen/actions';

/**
 * This browser was an Orders screen and is not any more: signed out here, by the owner, or its
 * session ended. "Set it up" forgets it and shows the setup.
 */
export function ScreenSignedOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-phone flex-col items-center justify-center gap-6 px-screen py-12"
    >
      <AbarLogo />
      <EmptyState
        icon={<MonitorOff />}
        title={tStaff('ordersScreen.signedOut.title')}
        body={tStaff('ordersScreen.signedOut.body')}
        headingLevel="h1"
        action={
          <Button
            loading={busy}
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void forgetScreenAction().then(() => {
                router.refresh();
              });
            }}
          >
            {tStaff('ordersScreen.signedOut.action')}
          </Button>
        }
      />
    </main>
  );
}

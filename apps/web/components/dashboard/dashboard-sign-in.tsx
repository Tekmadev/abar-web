'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { Store } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';

import { OwnerSignIn } from '@/components/auth/owner-sign-in';
import { AbarLogo } from '@/components/brand/abar-logo';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { signOutOwnerAction } from '@/lib/orders-screen/actions';

function SignedOutPage({ children }: { children: ReactNode }) {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-phone flex-col gap-8 px-screen py-10"
    >
      <AbarLogo priority />
      {children}
    </main>
  );
}

/** The dashboard before signing in: an owner or manager signs in with a texted code. */
export function DashboardSignIn() {
  const router = useRouter();
  return (
    <SignedOutPage>
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-h1 text-balance text-ink">
          {tStaff('dashboard.signIn.title')}
        </h1>
        <p className="text-body text-pretty text-muted">{tStaff('dashboard.signIn.body')}</p>
      </div>
      <OwnerSignIn
        onVerified={() => {
          router.refresh();
        }}
      />
    </SignedOutPage>
  );
}

/** Signed in with an account that runs no restaurant, a diner's for example. */
export function NoRestaurant({ signedInAs }: { signedInAs: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const switchAccount = async () => {
    setBusy(true);
    try {
      await signOutOwnerAction();
      router.refresh();
    } catch {
      setBusy(false);
    }
  };
  return (
    <SignedOutPage>
      <EmptyState
        headingLevel="h1"
        icon={<Store />}
        title={tStaff('ordersScreen.setup.notOwnerTitle')}
        body={
          <>
            {signedInAs === null ? null : (
              <span className="block">
                {tStaff('ordersScreen.setup.signedInAs', { who: signedInAs })}
              </span>
            )}
            {tStaff('ordersScreen.setup.notOwnerBody')}
          </>
        }
        action={
          <Button loading={busy} disabled={busy} onClick={() => void switchAccount()}>
            {tStaff('ordersScreen.setup.useAnother')}
          </Button>
        }
        className="my-auto"
      />
      <p role="status" className="sr-only">
        {busy ? t('a11y.loading') : ''}
      </p>
    </SignedOutPage>
  );
}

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
import { textButtonVariants } from '@/components/ui/text-button';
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

function SignInPage({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: ReactNode;
}) {
  const router = useRouter();
  return (
    <SignedOutPage>
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-h1 text-balance text-ink">{title}</h1>
        <p className="text-body text-pretty text-muted">{body}</p>
      </div>
      <OwnerSignIn
        onVerified={() => {
          router.refresh();
        }}
      />
      {children}
    </SignedOutPage>
  );
}

/**
 * The dashboard before signing in: an owner or manager signs in with a texted code. `setupHref`:
 * where someone without a restaurant on Abar sets one up.
 */
export function DashboardSignIn({ setupHref }: { setupHref: string }) {
  return (
    <SignInPage title={tStaff('dashboard.signIn.title')} body={tStaff('dashboard.signIn.body')}>
      <p className="text-body text-muted">
        {tStaff('dashboard.signIn.newHere')}{' '}
        <a
          href={setupHref}
          className={textButtonVariants({ size: 'touch', className: 'text-body' })}
        >
          {tStaff('dashboard.signIn.setUp')}
        </a>
      </p>
    </SignInPage>
  );
}

/** The setup pages before signing in. The same code makes the account of a new owner. */
export function SetupSignIn() {
  return <SignInPage title={tStaff('setup.titleNew')} body={tStaff('setup.signIn.body')} />;
}

/** Signed in with an account that runs no restaurant, a diner's for example. */
export function NoRestaurant({
  signedInAs,
  setupHref,
}: {
  signedInAs: string | null;
  setupHref: string;
}) {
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
            {tStaff('dashboard.noRestaurant')}
          </>
        }
        action={
          <div className="flex flex-col items-center gap-3">
            <Button asChild>
              <a href={setupHref}>{tStaff('dashboard.signIn.setUp')}</a>
            </Button>
            <Button
              variant="secondary"
              loading={busy}
              disabled={busy}
              onClick={() => void switchAccount()}
            >
              {tStaff('ordersScreen.setup.useAnother')}
            </Button>
          </div>
        }
        className="my-auto"
      />
      <p role="status" className="sr-only">
        {busy ? t('a11y.loading') : ''}
      </p>
    </SignedOutPage>
  );
}

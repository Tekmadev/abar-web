'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { ManagedRestaurant } from '@tekmadev/abar-shared/schemas';
import { Store } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type RefObject, type SubmitEvent, useEffect, useId, useRef, useState } from 'react';

import { OwnerSignIn } from '@/components/auth/owner-sign-in';
import { STEP_TITLE_ID, StepHeading } from '@/components/auth/sign-in-step';
import { AbarLogo } from '@/components/brand/abar-logo';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { ChoiceRow } from '@/components/ui/choice-row';
import { EmptyState } from '@/components/ui/empty-state';
import { TextButton } from '@/components/ui/text-button';
import { TextInput } from '@/components/ui/text-input';
import { track } from '@/lib/analytics/client';
import { pairDeviceAction, signOutOwnerAction } from '@/lib/orders-screen/actions';
import type { PairDeviceError, SetupStart } from '@/lib/orders-screen/flow';

type Step =
  /** `back`: they came back to it, so its heading takes the focus. */
  | { kind: 'sign_in'; back: boolean }
  | { kind: 'choose'; signedInAs: string | null; restaurants: ManagedRestaurant[] };

function pairMessage(error: PairDeviceError): string {
  switch (error) {
    case 'signed_out':
      return t('signInError.session_expired');
    case 'not_allowed':
      return tStaff('ordersScreen.setup.notOwnerBody');
    case 'invalid':
    case 'unavailable':
      return tStaff('ordersScreen.setup.failed');
  }
}

/**
 * Setting a device up as the restaurant's Orders screen (D1). An owner or manager signs in with
 * a texted code, picks the restaurant and names the screen, then "Use this device as the
 * Orders screen" turns this browser into the screen and ends their own sign-in here.
 */
export function OrdersSetup({ start }: { start: SetupStart }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(
    start.step === 'phone'
      ? { kind: 'sign_in', back: false }
      : { kind: 'choose', signedInAs: start.signedInAs, restaurants: start.restaurants },
  );
  const [notice, setNotice] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    // Not on arrival: the page's own heading comes first then.
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    if (step.kind === 'choose') headingRef.current?.focus();
  }, [step.kind]);

  const switchAccount = async () => {
    await signOutOwnerAction();
    setNotice(null);
    setStep({ kind: 'sign_in', back: true });
  };

  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-phone flex-col gap-8 px-screen py-10"
    >
      <AbarLogo priority />
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-h1 text-balance text-ink">
          {tStaff('ordersScreen.setup.title')}
        </h1>
        <p className="text-body text-pretty text-muted">{tStaff('ordersScreen.setup.body')}</p>
      </div>
      {step.kind === 'sign_in' ? (
        <OwnerSignIn
          phoneTitle={tStaff('ordersScreen.setup.phoneTitle')}
          notice={notice}
          focusOnShow={step.back}
          onVerified={(signedInAs, restaurants) => {
            setNotice(null);
            setStep({ kind: 'choose', signedInAs, restaurants });
          }}
        />
      ) : (
        <ChooseStep
          headingRef={headingRef}
          signedInAs={step.signedInAs}
          restaurants={step.restaurants}
          onUseAnother={() => void switchAccount()}
          onSignedOut={() => {
            setNotice(t('signInError.session_expired'));
            setStep({ kind: 'sign_in', back: true });
          }}
          onPaired={() => {
            router.refresh();
          }}
        />
      )}
    </main>
  );
}

function ChooseStep({
  headingRef,
  signedInAs,
  restaurants,
  onUseAnother,
  onSignedOut,
  onPaired,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  signedInAs: string | null;
  restaurants: ManagedRestaurant[];
  onUseAnother: () => void;
  onSignedOut: () => void;
  onPaired: () => void;
}) {
  const name = useId();
  const [restaurantId, setRestaurantId] = useState(restaurants[0]?.id ?? '');
  const [label, setLabel] = useState(tStaff('ordersScreen.setup.defaultName'));
  const [labelError, setLabelError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const signedIn = (switchButton: boolean) =>
    signedInAs === null ? null : (
      <p className="text-small text-muted">
        {tStaff('ordersScreen.setup.signedInAs', { who: signedInAs })}
        {switchButton ? (
          <>
            {' '}
            <TextButton onClick={onUseAnother}>
              {tStaff('ordersScreen.setup.useAnother')}
            </TextButton>
          </>
        ) : null}
      </p>
    );

  if (restaurants.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        {signedIn(false)}
        <EmptyState
          icon={<Store />}
          title={tStaff('ordersScreen.setup.notOwnerTitle')}
          body={tStaff('ordersScreen.setup.notOwnerBody')}
          action={
            <Button variant="secondary" onClick={onUseAnother}>
              {tStaff('ordersScreen.setup.useAnother')}
            </Button>
          }
          className="rounded-card bg-surface"
        />
      </div>
    );
  }

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = label.trim();
    if (trimmed === '') {
      setLabelError(t('errors.required'));
      return;
    }
    setBusy(true);
    setError(null);
    const result = await pairDeviceAction({ restaurantId, label: trimmed });
    if (result.ok) {
      const restaurant = restaurants.find((item) => item.id === restaurantId);
      track('orders_screen_paired', { restaurant: restaurant?.slug ?? '' });
      onPaired();
      return;
    }
    setBusy(false);
    if (result.error === 'signed_out') {
      onSignedOut();
      return;
    }
    setError(pairMessage(result.error));
  };

  return (
    <section className="flex flex-col gap-5" aria-labelledby={STEP_TITLE_ID}>
      {signedIn(true)}
      <StepHeading headingRef={headingRef} title={tStaff('ordersScreen.setup.chooseTitle')} />
      {error === null ? null : <Banner tone="danger" title={error} />}
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
        <fieldset className="flex flex-col">
          <legend className="sr-only">{tStaff('ordersScreen.setup.chooseTitle')}</legend>
          {restaurants.map((restaurant, index) => (
            <ChoiceRow
              key={restaurant.id}
              type="radio"
              name={name}
              label={restaurant.name}
              checked={restaurantId === restaurant.id}
              divider={index > 0}
              onCheckedChange={() => {
                setRestaurantId(restaurant.id);
              }}
            />
          ))}
        </fieldset>
        <TextInput
          label={tStaff('ordersScreen.setup.nameLabel')}
          hint={tStaff('ordersScreen.setup.nameHint')}
          value={label}
          maxLength={60}
          error={labelError}
          onChange={(event) => {
            setLabel(event.target.value);
            setLabelError(undefined);
          }}
        />
        <Button type="submit" size="lg" fullWidth loading={busy} disabled={busy}>
          {tStaff('ordersScreen.setup.use')}
        </Button>
      </form>
    </section>
  );
}

'use client';

import { t, tPlural } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { formatNanp } from '@tekmadev/abar-shared/phone';
import type { ManagedRestaurant } from '@tekmadev/abar-shared/schemas';
import { Store } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ReactNode, type SubmitEvent, useEffect, useId, useRef, useState } from 'react';

import { AbarLogo } from '@/components/brand/abar-logo';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { ChoiceRow } from '@/components/ui/choice-row';
import { CodeInput } from '@/components/ui/code-input';
import { EmptyState } from '@/components/ui/empty-state';
import { PhoneInput } from '@/components/ui/phone-input';
import { TextButton } from '@/components/ui/text-button';
import { TextInput } from '@/components/ui/text-input';
import { usePageLive } from '@/components/ui/typed-before-hydration';
import { useResendWait } from '@/components/ui/use-resend-wait';
import { track } from '@/lib/analytics/client';
import type { AuthError } from '@/lib/auth/gotrue';
import {
  pairDeviceAction,
  sendOwnerCodeAction,
  signOutOwnerAction,
  verifyOwnerCodeAction,
} from '@/lib/orders-screen/actions';
import type { PairDeviceError, SetupStart } from '@/lib/orders-screen/flow';

type Step =
  | { kind: 'phone' }
  | { kind: 'code'; phone: string; digits: string }
  | { kind: 'choose'; signedInAs: string | null; restaurants: ManagedRestaurant[] };

const STEP_TITLE_ID = 'orders-setup-step';

function authMessage(error: AuthError): string {
  return error === 'phone_exists' ? t('errors.generic') : t(`signInError.${error}`);
}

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
      ? { kind: 'phone' }
      : { kind: 'choose', signedInAs: start.signedInAs, restaurants: start.restaurants },
  );
  const [phone, setPhone] = useState<{ digits: string; e164?: string }>({ digits: '' });
  const [notice, setNotice] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    // Not on arrival: the page's own heading comes first then.
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    if (step.kind !== 'code') headingRef.current?.focus();
  }, [step.kind]);

  const switchAccount = async () => {
    await signOutOwnerAction();
    setPhone({ digits: '' });
    setNotice(null);
    setStep({ kind: 'phone' });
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
      {step.kind === 'phone' ? (
        <PhoneStep
          headingRef={headingRef}
          notice={notice}
          digits={phone.digits}
          e164={phone.e164}
          onDigits={(digits, e164) => {
            setPhone({ digits, e164 });
          }}
          onSent={(e164) => {
            setNotice(null);
            setStep({ kind: 'code', phone: e164, digits: phone.digits });
          }}
        />
      ) : step.kind === 'code' ? (
        <CodeStep
          headingRef={headingRef}
          phone={step.phone}
          digits={step.digits}
          onBack={() => {
            setStep({ kind: 'phone' });
          }}
          onVerified={(signedInAs, restaurants) => {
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
            setStep({ kind: 'phone' });
          }}
          onPaired={() => {
            router.refresh();
          }}
        />
      )}
    </main>
  );
}

function StepHeading({
  headingRef,
  title,
  body,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  title: string;
  body?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <h2
        ref={headingRef}
        id={STEP_TITLE_ID}
        tabIndex={-1}
        className="font-heading text-h2 text-ink focus-visible:outline-none"
      >
        {title}
      </h2>
      {body === undefined ? null : <p className="text-body text-muted">{body}</p>}
    </div>
  );
}

function PhoneStep({
  headingRef,
  notice,
  digits,
  e164,
  onDigits,
  onSent,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  notice: string | null;
  digits: string;
  e164: string | undefined;
  onDigits: (digits: string, e164: string | undefined) => void;
  onSent: (e164: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const live = usePageLive();

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (e164 === undefined) {
      setError(t('signInError.invalid_phone'));
      return;
    }
    setBusy(true);
    setError(undefined);
    const result = await sendOwnerCodeAction({ phone: e164 });
    setBusy(false);
    if (result.ok) {
      onSent(e164);
      return;
    }
    setError(authMessage(result.error));
  };

  return (
    <section className="flex flex-col gap-5" aria-labelledby={STEP_TITLE_ID}>
      <StepHeading headingRef={headingRef} title={tStaff('ordersScreen.setup.phoneTitle')} />
      {notice === null ? null : <Banner tone="warning" title={notice} />}
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <PhoneInput
          value={digits}
          onValueChange={onDigits}
          hint={t('fields.mobileNumberHint')}
          error={error}
          autoComplete="tel-national"
          required
        />
        <Button type="submit" size="lg" fullWidth loading={busy} disabled={!live || busy}>
          {t('signIn.sendCode')}
        </Button>
      </form>
    </section>
  );
}

function CodeStep({
  headingRef,
  phone,
  digits,
  onBack,
  onVerified,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  phone: string;
  digits: string;
  onBack: () => void;
  onVerified: (signedInAs: string | null, restaurants: ManagedRestaurant[]) => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [status, setStatus] = useState('');
  const { secondsLeft, restart } = useResendWait();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const verify = async (value: string) => {
    if (busy || value.length < 6) return;
    setBusy(true);
    setError(undefined);
    const result = await verifyOwnerCodeAction({ phone, code: value });
    if (result.ok) {
      onVerified(result.signedInAs, result.restaurants);
      return;
    }
    setBusy(false);
    setError(authMessage(result.error));
  };

  const resend = async () => {
    setStatus('');
    setError(undefined);
    const result = await sendOwnerCodeAction({ phone });
    if (result.ok) {
      restart();
      setStatus(t('signIn.codeResent'));
      return;
    }
    setError(authMessage(result.error));
  };

  return (
    <section className="flex flex-col gap-5" aria-labelledby={STEP_TITLE_ID}>
      <StepHeading
        headingRef={headingRef}
        title={t('signIn.codeTitle')}
        body={t('signIn.codeSentTo', { phone: `+1 ${formatNanp(digits)}` })}
      />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void verify(code);
        }}
        className="flex flex-col gap-4"
      >
        <CodeInput
          ref={inputRef}
          value={code}
          onValueChange={setCode}
          onComplete={(value) => void verify(value)}
          error={error}
          hint={null}
          autoComplete="one-time-code"
        />
        <Button type="submit" size="lg" fullWidth loading={busy} disabled={code.length < 6}>
          {t('signIn.verify')}
        </Button>
      </form>
      <div className="flex flex-col items-start">
        {secondsLeft > 0 ? (
          <p className="flex min-h-touch items-center text-small text-muted">
            {tPlural('signIn.resendIn', secondsLeft)}
          </p>
        ) : (
          <TextButton size="touch" onClick={() => void resend()}>
            {t('signIn.resend')}
          </TextButton>
        )}
        <TextButton size="touch" onClick={onBack}>
          {t('signIn.changeNumber')}
        </TextButton>
        <p role="status" className="text-small text-muted">
          {status}
        </p>
      </div>
    </section>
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
  headingRef: React.RefObject<HTMLHeadingElement | null>;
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

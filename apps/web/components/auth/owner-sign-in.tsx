'use client';

import { t, tPlural } from '@tekmadev/abar-shared/copy';
import { formatNanp } from '@tekmadev/abar-shared/phone';
import type { ManagedRestaurant } from '@tekmadev/abar-shared/schemas';
import {
  type ReactNode,
  type RefObject,
  type SubmitEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { CodeInput } from '@/components/ui/code-input';
import { PhoneInput } from '@/components/ui/phone-input';
import { TextButton } from '@/components/ui/text-button';
import { usePageLive } from '@/components/ui/typed-before-hydration';
import { useResendWait } from '@/components/ui/use-resend-wait';
import type { AuthError } from '@/lib/auth/gotrue';
import { sendOwnerCodeAction, verifyOwnerCodeAction } from '@/lib/orders-screen/actions';

import { useRobotCheck } from './robot-check';

/** The id of the current step's heading, for the section it names. */
export const STEP_TITLE_ID = 'owner-sign-in-step';

function authMessage(error: AuthError): string {
  return error === 'phone_exists' ? t('errors.generic') : t(`signInError.${error}`);
}

export interface OwnerSignInProps {
  /** Over the phone field; leave it out when the page's own heading says it. */
  phoneTitle?: string;
  /** Why someone is back at the number, such as a sign-in that ended. */
  notice?: string | null;
  /** The person came here from another step of the page: the heading takes the focus. */
  focusOnShow?: boolean;
  /** Signed in on this browser, with the restaurants they run (none for a diner's account). */
  onVerified: (signedInAs: string | null, restaurants: ManagedRestaurant[]) => void;
}

/**
 * An owner or manager signs in with a texted code: to set up an Orders screen, and to open the
 * dashboard.
 */
export function OwnerSignIn({
  phoneTitle,
  notice = null,
  focusOnShow = false,
  onVerified,
}: OwnerSignInProps) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [phone, setPhone] = useState<{ digits: string; e164?: string }>({ digits: '' });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(focusOnShow);
  useEffect(() => {
    // Not on arrival: the page's own heading comes first then.
    if (moveFocus.current && sentTo === null) headingRef.current?.focus();
    moveFocus.current = true;
  }, [sentTo]);

  return sentTo === null ? (
    <PhoneStep
      headingRef={headingRef}
      title={phoneTitle}
      notice={notice}
      digits={phone.digits}
      e164={phone.e164}
      onDigits={(digits, e164) => {
        setPhone({ digits, e164 });
      }}
      onSent={setSentTo}
    />
  ) : (
    <CodeStep
      headingRef={headingRef}
      phone={sentTo}
      digits={phone.digits}
      onBack={() => {
        setSentTo(null);
      }}
      onVerified={onVerified}
    />
  );
}

export function StepHeading({
  headingRef,
  title,
  body,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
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
  title,
  notice,
  digits,
  e164,
  onDigits,
  onSent,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  title: string | undefined;
  notice: string | null;
  digits: string;
  e164: string | undefined;
  onDigits: (digits: string, e164: string | undefined) => void;
  onSent: (e164: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const live = usePageLive();
  const robot = useRobotCheck();

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (e164 === undefined) {
      setError(t('signInError.invalid_phone'));
      return;
    }
    setBusy(true);
    setError(undefined);
    const result = await sendOwnerCodeAction({ phone: e164, robotToken: await robot.ask() });
    setBusy(false);
    if (result.ok) {
      onSent(e164);
      return;
    }
    setError(authMessage(result.error));
  };

  return (
    <section
      className="flex flex-col gap-5"
      aria-labelledby={title === undefined ? undefined : STEP_TITLE_ID}
    >
      {title === undefined ? null : <StepHeading headingRef={headingRef} title={title} />}
      {notice === null ? null : <Banner tone="warning" title={notice} />}
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <PhoneInput
          value={digits}
          onValueChange={onDigits}
          onFocus={robot.prepare}
          hint={t('fields.mobileNumberHint')}
          error={error}
          autoComplete="tel-national"
          required
        />
        {robot.box}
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
  headingRef: RefObject<HTMLHeadingElement | null>;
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
  const [resending, setResending] = useState(false);
  const robot = useRobotCheck();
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
    if (resending) return;
    setStatus('');
    setError(undefined);
    setResending(true);
    const result = await sendOwnerCodeAction({ phone, robotToken: await robot.ask() });
    setResending(false);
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
        {robot.box}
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

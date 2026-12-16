'use client';

import { SMS_RESEND_WAIT_SECONDS } from '@tekmadev/abar-shared/constants';
import { t, tPlural } from '@tekmadev/abar-shared/copy';
import { formatNanp } from '@tekmadev/abar-shared/phone';
import { useRouter } from 'next/navigation';
import {
  type ReactNode,
  type RefObject,
  type SubmitEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { CodeInput } from '@/components/ui/code-input';
import { FieldError, fieldIds } from '@/components/ui/field-base';
import { GoogleButton } from '@/components/ui/google-button';
import { NativeSelect } from '@/components/ui/native-select';
import { PhoneInput } from '@/components/ui/phone-input';
import { TextButton } from '@/components/ui/text-button';
import { TextInput } from '@/components/ui/text-input';
import { usePageLive } from '@/components/ui/typed-before-hydration';
import { track } from '@/lib/analytics/client';
import type { AuthError } from '@/lib/auth/gotrue';
import type { TextPart } from '@/lib/linked-text';
import {
  finishClaimAction,
  sendCodeAction,
  signOutAction,
  verifyCodeAction,
} from '@/lib/welcome/actions';
import type { DetailsDefaults, FinishError, VerifyResult, WelcomeStart } from '@/lib/welcome/flow';

/** What checking a code sent while linking Google says (flow.ts). */
type VerifiedLink = NonNullable<Extract<VerifyResult, { ok: true }>['link']>;

type Step = 'phone' | 'add_phone' | 'code' | 'details';

/** One step shows at a time, so its heading can have a fixed id. */
const STEP_TITLE_ID = 'welcome-step-title';

export interface WelcomeClaimProps {
  restaurant: { slug: string; name: string };
  start: WelcomeStart;
  /** `/auth/google?next=...`, or null while Google sign-in is off. */
  googleHref: string | null;
  /** Back from Google without a session (`?google=failed`). */
  googleFailed: boolean;
  /** "I agree to the Terms and Privacy Notice", with its two links. */
  termsParts: TextPart[];
  /** The offers box's statement with the restaurant's name in it (`consent.promo`). */
  promoText: string;
}

/** The words for a sign-in problem. `phone_exists` only happens when adding a number. */
function authMessage(error: AuthError): string {
  return error === 'phone_exists' ? t('welcome.numberHasAccount') : t(`signInError.${error}`);
}

function finishMessage(error: FinishError): string {
  switch (error) {
    case 'claimed_on_another_account':
    case 'no_offer':
      return t(`welcome.results.${error}`);
    case 'unavailable_restaurant':
      return t('welcome.results.unavailable');
    case 'session_expired':
      return t('signInError.session_expired');
    case 'invalid':
    case 'unavailable':
      return t('errors.generic');
  }
}

/**
 * A2: signing up for a restaurant's welcome gift. The mobile number and its texted code first
 * (or Google, then the number), then the account details and the two boxes, then the gift. Each
 * step's heading takes focus when it appears, so a screen reader follows along.
 */
export function WelcomeClaim(props: WelcomeClaimProps) {
  const { restaurant, start } = props;
  const router = useRouter();
  const [step, setStep] = useState<Step>(start.step);
  const [signedInAs, setSignedInAs] = useState(start.signedInAs);
  const [defaults, setDefaults] = useState<DetailsDefaults>(start.defaults);
  const [addPhone, setAddPhone] = useState(start.step === 'add_phone');
  const [phone, setPhone] = useState<{ digits: string; e164?: string }>({ digits: '' });
  const [notice, setNotice] = useState<string | null>(null);
  // After Google, the number had an account: its code signs in there and connects Google.
  const [linking, setLinking] = useState(false);
  const [linkResult, setLinkResult] = useState<boolean | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    // Not on arrival: the page's own heading comes first then. The code step focuses its
    // field instead, so the code can be typed (or filled in from the text) at once.
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    if (step !== 'code') headingRef.current?.focus();
  }, [step]);

  const signOut = async () => {
    await signOutAction();
    setSignedInAs(null);
    setDefaults({ firstName: '', email: '', birthday: null });
    setAddPhone(false);
    setPhone({ digits: '' });
    setNotice(null);
    setLinking(false);
    setLinkResult(null);
    setStep('phone');
  };

  const signedInLine =
    signedInAs === null ? null : (
      <p className="text-small text-muted">
        {t('welcome.signedInAs', { name: signedInAs })}{' '}
        <TextButton
          onClick={() => {
            void signOut();
          }}
        >
          {t('welcome.notYou')} {t('welcome.signOut')}
        </TextButton>
      </p>
    );

  return (
    <div className="flex flex-col gap-6">
      {step === 'phone' || step === 'add_phone' ? (
        <PhoneStep
          headingRef={headingRef}
          title={step === 'phone' ? t('welcome.signUpTitle') : t('welcome.phoneTitle')}
          body={step === 'phone' ? t('welcome.signUpBody') : t('welcome.phoneBody')}
          googleHref={step === 'phone' ? props.googleHref : null}
          googleFailed={step === 'phone' && props.googleFailed}
          notice={notice}
          digits={phone.digits}
          onDigits={(digits, e164) => {
            setPhone({ digits, e164 });
          }}
          onSent={(linkingNow) => {
            track('welcome_code_sent', {
              restaurant: restaurant.slug,
              add_phone: addPhone,
              linking: linkingNow,
            });
            setLinking(linkingNow);
            setNotice(null);
            setStep('code');
          }}
          onFailed={(error) => {
            track('welcome_failed', { restaurant: restaurant.slug, step: 'send_code', error });
          }}
          e164={phone.e164}
          footer={signedInLine}
        />
      ) : null}
      {step === 'code' && phone.e164 !== undefined ? (
        <CodeStep
          headingRef={headingRef}
          phone={phone.e164}
          digits={phone.digits}
          addPhone={addPhone}
          linking={linking}
          restaurant={restaurant.slug}
          onBack={() => {
            setStep(addPhone ? 'add_phone' : 'phone');
          }}
          onVerified={(next, link) => {
            track('welcome_code_verified', { restaurant: restaurant.slug, add_phone: addPhone });
            if (link !== undefined) {
              track('welcome_google_linked', {
                restaurant: restaurant.slug,
                linked: link.googleLinked,
              });
              setSignedInAs(link.signedInAs);
              setLinkResult(link.googleLinked);
            }
            setDefaults(next);
            setStep('details');
          }}
        />
      ) : null}
      {step === 'details' ? (
        <DetailsStep
          headingRef={headingRef}
          defaults={defaults}
          termsParts={props.termsParts}
          promoText={props.promoText}
          restaurant={restaurant.slug}
          notice={
            linkResult === null ? null : (
              <Banner
                tone={linkResult ? 'success' : 'info'}
                title={linkResult ? t('welcome.googleLinked') : t('welcome.googleNotLinked')}
              />
            )
          }
          footer={signedInLine}
          onDone={(path) => {
            router.push(path);
          }}
          onSignedOut={() => {
            setSignedInAs(null);
            setAddPhone(false);
            setLinking(false);
            setLinkResult(null);
            setNotice(t('signInError.session_expired'));
            setStep('phone');
          }}
        />
      ) : null}
    </div>
  );
}

function StepHeading({
  headingRef,
  title,
  body,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  title: string;
  body: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <h2
        ref={headingRef}
        id={STEP_TITLE_ID}
        tabIndex={-1}
        className="font-heading text-h2 focus-visible:outline-none"
      >
        {title}
      </h2>
      <p className="text-body text-muted">{body}</p>
    </div>
  );
}

function PhoneStep({
  headingRef,
  title,
  body,
  googleHref,
  googleFailed,
  notice,
  digits,
  e164,
  onDigits,
  onSent,
  onFailed,
  footer,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  title: string;
  body: string;
  googleHref: string | null;
  googleFailed: boolean;
  notice: string | null;
  digits: string;
  e164: string | undefined;
  onDigits: (digits: string, e164: string | undefined) => void;
  /** `linking`: the number has an account of its own, which the code signs in to. */
  onSent: (linking: boolean) => void;
  onFailed: (error: AuthError) => void;
  footer: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  // The form works only once the page's scripts run. Until then "Send code" waits, so an early
  // tap does not reload the page and lose the number; the number typed meanwhile is kept
  // (PhoneInput takes it over as the page goes live).
  const live = usePageLive();

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (e164 === undefined) {
      setError(t('signInError.invalid_phone'));
      return;
    }
    setBusy(true);
    setError(undefined);
    const result = await sendCodeAction({ phone: e164 });
    setBusy(false);
    if (result.ok) {
      onSent(result.linking === true);
      return;
    }
    onFailed(result.error);
    setError(authMessage(result.error));
  };

  return (
    <section className="flex flex-col gap-5" aria-labelledby={STEP_TITLE_ID}>
      <StepHeading headingRef={headingRef} title={title} body={body} />
      {notice === null ? null : <Banner tone="warning" title={notice} />}
      {googleFailed ? <Banner tone="warning" title={t('welcome.googleFailed')} /> : null}
      {googleHref === null ? null : (
        <>
          <GoogleButton href={googleHref} fullWidth>
            {t('welcome.google')}
          </GoogleButton>
          <p className="flex items-center gap-3 text-small text-muted" aria-hidden="true">
            <span className="h-px flex-1 bg-line" />
            {t('welcome.or')}
            <span className="h-px flex-1 bg-line" />
          </p>
        </>
      )}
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
      {footer}
    </section>
  );
}

/**
 * Seconds until a new code may be asked for, from when the step first shows or `restart`
 * runs. The clock is read only in the browser, never while the page is rendered on the server.
 */
function useResendWait(): { secondsLeft: number; restart: () => void } {
  const [secondsLeft, setSecondsLeft] = useState(SMS_RESEND_WAIT_SECONDS);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const until = Date.now() + SMS_RESEND_WAIT_SECONDS * 1000;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) window.clearInterval(timer);
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [round]);
  return {
    secondsLeft,
    restart: () => {
      setSecondsLeft(SMS_RESEND_WAIT_SECONDS);
      setRound((value) => value + 1);
    },
  };
}

/**
 * The code step on its own, for the component gallery: the claim reaches it only after a code
 * was sent.
 */
export { CodeStep as WelcomeCodeStep };

function CodeStep({
  headingRef,
  phone,
  digits,
  addPhone,
  linking = false,
  restaurant,
  onBack,
  onVerified,
  focusOnShow = true,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  phone: string;
  digits: string;
  addPhone: boolean;
  /** After Google, the number has an account: the code signs in to it and connects Google. */
  linking?: boolean;
  restaurant: string;
  onBack: () => void;
  onVerified: (defaults: DetailsDefaults, link?: VerifiedLink) => void;
  /** Moves focus to the code as the step shows; off where it shows with the page (the gallery). */
  focusOnShow?: boolean;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [status, setStatus] = useState('');
  const { secondsLeft, restart: restartWait } = useResendWait();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusOnShow) inputRef.current?.focus();
  }, [focusOnShow]);

  const verify = async (value: string) => {
    if (busy || value.length < 6) return;
    setBusy(true);
    setError(undefined);
    const result = await verifyCodeAction({ phone, code: value });
    if (result.ok) {
      onVerified(result.defaults, result.link);
      return;
    }
    setBusy(false);
    track('welcome_failed', { restaurant, step: 'verify_code', error: result.error });
    setError(authMessage(result.error));
  };

  const resend = async () => {
    setStatus('');
    setError(undefined);
    const result = await sendCodeAction({ phone });
    if (result.ok) {
      restartWait();
      setStatus(t('signIn.codeResent'));
      track('welcome_code_sent', {
        restaurant,
        add_phone: addPhone,
        linking: result.linking === true,
      });
      return;
    }
    track('welcome_failed', { restaurant, step: 'send_code', error: result.error });
    setError(authMessage(result.error));
  };

  return (
    <section className="flex flex-col gap-5" aria-labelledby={STEP_TITLE_ID}>
      <StepHeading
        headingRef={headingRef}
        title={t('signIn.codeTitle')}
        body={
          linking
            ? t('welcome.linkCodeBody', { phone: `+1 ${formatNanp(digits)}` })
            : t('signIn.codeSentTo', { phone: `+1 ${formatNanp(digits)}` })
        }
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
          // The heading and the line under it already say a code went to this number.
          hint={null}
          autoComplete="one-time-code"
        />
        <Button type="submit" size="lg" fullWidth loading={busy} disabled={code.length < 6}>
          {t('signIn.verify')}
        </Button>
      </form>
      {/* Words, flush with the text above, rather than boxes indented by their padding. */}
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

const MONTHS = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('en-CA', { month: 'long', timeZone: 'UTC' }).format(
    Date.UTC(2000, index, 1),
  ),
);
const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

type DetailsField = 'firstName' | 'email' | 'birthday' | 'acceptTerms';

function DetailsStep({
  headingRef,
  defaults,
  termsParts,
  promoText,
  restaurant,
  notice = null,
  footer,
  onDone,
  onSignedOut,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  defaults: DetailsDefaults;
  termsParts: TextPart[];
  promoText: string;
  restaurant: string;
  /** Shown under the heading: whether Google was connected, after linking. */
  notice?: ReactNode;
  footer: ReactNode;
  onDone: (path: string) => void;
  onSignedOut: () => void;
}) {
  const [firstName, setFirstName] = useState(defaults.firstName);
  const [email, setEmail] = useState(defaults.email);
  const [month, setMonth] = useState(defaults.birthday?.month.toString() ?? '');
  const [day, setDay] = useState(defaults.birthday?.day.toString() ?? '');
  const [terms, setTerms] = useState(false);
  const [promo, setPromo] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<DetailsField, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const birthdayId = useId();
  const newTabId = useId();
  const termsErrorId = useId();

  const check = (): Partial<Record<DetailsField, string>> => {
    const found: Partial<Record<DetailsField, string>> = {};
    if (firstName.trim() === '') found.firstName = t('errors.required');
    if (!EMAIL.test(email.trim())) found.email = t('welcome.emailInvalid');
    if ((month === '') !== (day === '')) found.birthday = t('errors.required');
    else if (
      month !== '' &&
      Number(day) > new Date(Date.UTC(2000, Number(month), 0)).getUTCDate()
    ) {
      found.birthday = t('welcome.birthdayInvalid');
    }
    if (!terms) found.acceptTerms = t('welcome.termsRequired');
    return found;
  };

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = check();
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    const result = await finishClaimAction({
      restaurantSlug: restaurant,
      promoConsent: promo,
      details: {
        firstName: firstName.trim(),
        email: email.trim(),
        birthday: month === '' ? null : { month: Number(month), day: Number(day) },
        acceptTerms: true,
      },
    });
    if (result.ok) {
      track('welcome_claimed', {
        restaurant,
        result: result.isNew ? 'claimed' : 'already_claimed',
        promo,
      });
      onDone(result.rewardPath);
      return;
    }
    setBusy(false);
    track('welcome_failed', { restaurant, step: 'finish', error: result.error });
    if (result.error === 'session_expired') {
      onSignedOut();
      return;
    }
    if (result.error === 'invalid') {
      const fields = result.fields ?? [];
      setErrors({
        ...(fields.includes('firstName') ? { firstName: t('errors.required') } : {}),
        ...(fields.includes('email') ? { email: t('welcome.emailInvalid') } : {}),
        ...(fields.includes('birthday') ? { birthday: t('welcome.birthdayInvalid') } : {}),
        ...(fields.includes('acceptTerms') ? { acceptTerms: t('welcome.termsRequired') } : {}),
      });
      if (fields.length > 0) return;
    }
    setFailure(finishMessage(result.error));
  };

  return (
    <section className="flex flex-col gap-5" aria-labelledby={STEP_TITLE_ID}>
      <StepHeading
        headingRef={headingRef}
        title={t('welcome.detailsTitle')}
        body={t('welcome.detailsBody')}
      />
      {notice}
      {failure === null ? null : <Banner tone="danger" title={failure} />}
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <TextInput
          label={t('fields.firstName')}
          value={firstName}
          onChange={(event) => {
            setFirstName(event.target.value);
          }}
          error={errors.firstName}
          autoComplete="given-name"
          maxLength={60}
          required
        />
        <TextInput
          label={t('welcome.email')}
          type="email"
          inputMode="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
          hint={t('welcome.emailHint')}
          error={errors.email}
          autoComplete="email"
          maxLength={254}
          required
        />
        <fieldset
          className="flex flex-col gap-1.5"
          aria-describedby={[
            errors.birthday ? fieldIds(birthdayId).error : null,
            fieldIds(birthdayId).hint,
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <legend className="pb-1.5 text-small font-semibold text-ink">
            {t('welcome.birthday')}
            <span className="font-normal text-muted"> ({t('common.optional')})</span>
          </legend>
          <div className="flex gap-3">
            <label className="flex flex-1 flex-col gap-1 text-small text-muted">
              {t('welcome.birthdayMonth')}
              <NativeSelect
                value={month}
                onChange={(event) => {
                  setMonth(event.target.value);
                }}
                aria-invalid={errors.birthday ? true : undefined}
                autoComplete="bday-month"
              >
                <option value="" />
                {MONTHS.map((name, index) => (
                  <option key={name} value={index + 1}>
                    {name}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <label className="flex w-28 flex-col gap-1 text-small text-muted">
              {t('welcome.birthdayDay')}
              <NativeSelect
                value={day}
                onChange={(event) => {
                  setDay(event.target.value);
                }}
                aria-invalid={errors.birthday ? true : undefined}
                autoComplete="bday-day"
              >
                <option value="" />
                {DAYS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </NativeSelect>
            </label>
          </div>
          {errors.birthday ? (
            <FieldError id={fieldIds(birthdayId).error}>{errors.birthday}</FieldError>
          ) : null}
          <p id={fieldIds(birthdayId).hint} className="text-small text-muted">
            {t('welcome.birthdayHint')}
          </p>
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <Checkbox
            card
            checked={terms}
            onCheckedChange={(checked) => {
              setTerms(checked === true);
            }}
            aria-invalid={errors.acceptTerms ? true : undefined}
            aria-describedby={errors.acceptTerms ? termsErrorId : undefined}
            aria-required
            label={<LinkedText parts={termsParts} describedBy={newTabId} />}
          />
          {errors.acceptTerms ? (
            <FieldError id={termsErrorId}>{errors.acceptTerms}</FieldError>
          ) : null}
          <span id={newTabId} className="sr-only">
            {t('a11y.newTab')}
          </span>
        </div>
        <Checkbox
          card
          checked={promo}
          onCheckedChange={(checked) => {
            setPromo(checked === true);
          }}
          label={promoText}
        />
        <Button type="submit" size="lg" fullWidth loading={busy}>
          {busy ? t('welcome.gettingReward') : t('welcome.getReward')}
        </Button>
      </form>
      {footer}
    </section>
  );
}

function LinkedText({ parts, describedBy }: { parts: TextPart[]; describedBy: string }) {
  return parts.map((part) =>
    part.href === undefined ? (
      part.text
    ) : (
      <a
        key={part.href}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer"
        aria-describedby={describedBy}
        className="rounded-checkbox font-semibold text-ink underline underline-offset-2 focus-visible:focus-ring"
      >
        {part.text}
      </a>
    ),
  );
}

'use client';

import { t, tPlural } from '@tekmadev/abar-shared/copy';
import { formatNanp } from '@tekmadev/abar-shared/phone';
import {
  type ReactNode,
  type RefObject,
  type SubmitEvent,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from 'react';

import { useRobotCheck } from '@/components/auth/robot-check';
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
import { useResendWait } from '@/components/ui/use-resend-wait';
import { track } from '@/lib/analytics/client';
import type { AuthError } from '@/lib/auth/gotrue';
import type { TextPart } from '@/lib/linked-text';
import { finishClaimAction, sendCodeAction, verifyCodeAction } from '@/lib/welcome/actions';
import type { DetailsDefaults, SignUpWords, VerifyResult, WelcomeStart } from '@/lib/welcome/flow';

type Step = 'phone' | 'add_phone' | 'code' | 'details';

/** What an accepted code says, when there are details left to ask. */
type Verified = Extract<VerifyResult, { ok: true }>;

/** One step shows at a time, so its heading can have a fixed id. */
const STEP_TITLE_ID = 'welcome-step-title';

export interface WelcomeClaimProps {
  /** The restaurant's slug and the order the guest placed there, which the last step claims. */
  order: { restaurantSlug: string; orderId: string };
  start: WelcomeStart;
  /** `/auth/google?next=...`, or null while Google sign-in is off. */
  googleHref: string | null;
  /** Back from Google without a session (`?google=failed`). */
  googleFailed: boolean;
  /** "I agree to the Terms and Privacy Notice", with its two links. */
  termsParts: TextPart[];
  /** The offers box's statement with the restaurant's name in it (`consent.promo`). */
  promoText: string;
  /** What the steps say, read on the server (lib/orders/perks.ts). */
  words: SignUpWords;
}

/** The words for a sign-in problem. `phone_exists` only happens when adding a number. */
function authMessage(error: AuthError, words: SignUpWords): string {
  return error === 'phone_exists' ? words.numberHasAccount : t(`signInError.${error}`);
}

/**
 * A2: signing up for what an order gives. The mobile number and its texted code first (or Google,
 * then the number), then the account's details and the two boxes. A guest whose name and email are
 * known is done with the code. The last step's action claims the order and opens its page. Each
 * step's heading takes focus when it appears, so a screen reader follows along.
 */
export function WelcomeClaim({
  order,
  start,
  googleHref,
  googleFailed,
  termsParts,
  promoText,
  words,
}: WelcomeClaimProps) {
  const restaurant = order.restaurantSlug;
  const [step, setStep] = useState<Step>(start.step);
  const [defaults, setDefaults] = useState<DetailsDefaults>(start.defaults);
  const [addPhone, setAddPhone] = useState(start.step === 'add_phone');
  const [phone, setPhone] = useState<{ digits: string; e164?: string }>({ digits: '' });
  const [notice, setNotice] = useState<string | null>(null);
  // After Google, the number had an account: its code signs in there and connects Google.
  const [linking, setLinking] = useState(false);
  const [linkResult, setLinkResult] = useState<boolean | null>(null);
  // The boxes stay as they are from the number, where they are after Google, to the last step.
  const [terms, setTerms] = useState(false);
  const [promo, setPromo] = useState(false);
  const boxes: Boxes = {
    terms,
    onTermsChange: setTerms,
    termsParts,
    promo,
    onPromoChange: setPromo,
    promoText,
  };

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    track('welcome_claim_started', { restaurant, step: start.step });
  }, [restaurant, start.step]);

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

  return (
    <div className="flex flex-col gap-6">
      {step === 'phone' || step === 'add_phone' ? (
        <PhoneStep
          headingRef={headingRef}
          title={step === 'phone' ? words.title : t('welcome.phoneTitle')}
          body={step === 'phone' ? words.body : words.phoneBody}
          words={words}
          googleHref={step === 'phone' ? googleHref : null}
          googleFailed={step === 'phone' && googleFailed}
          notice={notice}
          // After Google there is nothing else to ask, so the boxes are here.
          boxes={step === 'add_phone' ? boxes : null}
          digits={phone.digits}
          onDigits={(digits, e164) => {
            setPhone({ digits, e164 });
          }}
          onSent={(linkingNow) => {
            track('welcome_code_sent', { restaurant, add_phone: addPhone, linking: linkingNow });
            setLinking(linkingNow);
            setNotice(null);
            setStep('code');
          }}
          onFailed={(error) => {
            track('welcome_failed', { restaurant, step: 'send_code', error });
          }}
          e164={phone.e164}
        />
      ) : null}
      {step === 'code' && phone.e164 !== undefined ? (
        <CodeStep
          headingRef={headingRef}
          phone={phone.e164}
          digits={phone.digits}
          addPhone={addPhone}
          linking={linking}
          order={order}
          acceptTerms={terms}
          promoConsent={promo}
          words={words}
          onBack={() => {
            setStep(addPhone ? 'add_phone' : 'phone');
          }}
          onVerified={({ defaults: next, googleLinked }) => {
            setLinkResult(googleLinked);
            setDefaults(next);
            setStep('details');
          }}
        />
      ) : null}
      {step === 'details' ? (
        <DetailsStep
          headingRef={headingRef}
          defaults={defaults}
          boxes={boxes}
          order={order}
          words={words}
          notice={
            linkResult === null ? null : (
              <Banner
                tone={linkResult ? 'success' : 'info'}
                title={linkResult ? t('welcome.googleLinked') : t('welcome.googleNotLinked')}
              />
            )
          }
          onSignedOut={() => {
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
  words,
  googleHref,
  googleFailed,
  notice,
  boxes,
  digits,
  e164,
  onDigits,
  onSent,
  onFailed,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  title: string;
  body: string;
  words: SignUpWords;
  googleHref: string | null;
  googleFailed: boolean;
  notice: string | null;
  /** The two boxes, when this is the last thing asked; else null. */
  boxes: Boxes | null;
  digits: string;
  e164: string | undefined;
  onDigits: (digits: string, e164: string | undefined) => void;
  /** `linking`: the number has an account of its own, which the code signs in to. */
  onSent: (linking: boolean) => void;
  onFailed: (error: AuthError) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [termsError, setTermsError] = useState<string | undefined>();
  // The form works only once the page's scripts run. Until then "Send code" waits, so an early
  // tap does not reload the page and lose the number; the number typed meanwhile is kept
  // (PhoneInput takes it over as the page goes live).
  const live = usePageLive();
  const robot = useRobotCheck();

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const numberError = e164 === undefined ? t('signInError.invalid_phone') : undefined;
    const boxError = boxes?.terms === false ? t('welcome.termsRequired') : undefined;
    setError(numberError);
    setTermsError(boxError);
    if (e164 === undefined || boxError !== undefined) return;
    setBusy(true);
    const result = await sendCodeAction({ phone: e164, robotToken: await robot.ask() });
    setBusy(false);
    if (result.ok) {
      onSent(result.linking === true);
      return;
    }
    onFailed(result.error);
    setError(authMessage(result.error, words));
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
          onFocus={robot.prepare}
          hint={t('fields.mobileNumberHint')}
          error={error}
          autoComplete="tel-national"
          required
        />
        {boxes === null ? null : (
          <>
            {words.fromGoogle === null ? null : (
              <p className="text-small wrap-anywhere text-muted">{words.fromGoogle}</p>
            )}
            <BoxFields {...boxes} termsError={termsError} />
          </>
        )}
        {robot.box}
        <Button type="submit" size="lg" fullWidth loading={busy} disabled={!live || busy}>
          {t('signIn.sendCode')}
        </Button>
      </form>
    </section>
  );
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
  order,
  acceptTerms,
  promoConsent,
  words,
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
  order: WelcomeClaimProps['order'];
  acceptTerms: boolean;
  promoConsent: boolean;
  words: SignUpWords;
  onBack: () => void;
  onVerified: (verified: Verified) => void;
  /** Moves focus to the code as the step shows; off where it shows with the page (the gallery). */
  focusOnShow?: boolean;
}) {
  const { restaurantSlug: restaurant } = order;
  const [code, setCode] = useState('');
  const [busy, startVerifying] = useTransition();
  const [error, setError] = useState<string | undefined>();
  const [status, setStatus] = useState('');
  const { secondsLeft, restart: restartWait } = useResendWait();
  const [resending, setResending] = useState(false);
  const robot = useRobotCheck();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusOnShow) inputRef.current?.focus();
  }, [focusOnShow]);

  const verify = (value: string) => {
    if (busy || value.length < 6) return;
    setError(undefined);
    // A transition, as the action may answer by opening the order's page.
    startVerifying(async () => {
      const result = await verifyCodeAction({
        phone,
        code: value,
        order,
        acceptTerms,
        promoConsent,
      });
      if (result.ok) {
        track('welcome_code_verified', { restaurant, add_phone: addPhone });
        if (result.googleLinked !== null) {
          track('welcome_google_linked', { restaurant, linked: result.googleLinked });
        }
        onVerified(result);
        return;
      }
      track('welcome_failed', { restaurant, step: 'verify_code', error: result.error });
      setError(authMessage(result.error, words));
    });
  };

  const resend = async () => {
    if (resending) return;
    setStatus('');
    setError(undefined);
    setResending(true);
    const result = await sendCodeAction({ phone, robotToken: await robot.ask() });
    setResending(false);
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
    setError(authMessage(result.error, words));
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
          verify(code);
        }}
        className="flex flex-col gap-4"
      >
        <CodeInput
          ref={inputRef}
          value={code}
          onValueChange={setCode}
          onComplete={verify}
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

const MONTHS = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('en-CA', { month: 'long', timeZone: 'UTC' }).format(
    Date.UTC(2000, index, 1),
  ),
);
const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);

/** The two boxes, whose state the claim keeps from one step to the next. */
interface Boxes {
  terms: boolean;
  onTermsChange: (checked: boolean) => void;
  termsParts: TextPart[];
  promo: boolean;
  onPromoChange: (checked: boolean) => void;
  promoText: string;
}

/** The terms, which are required, and the restaurant's offers, which start unticked. */
function BoxFields({
  terms,
  onTermsChange,
  termsParts,
  promo,
  onPromoChange,
  promoText,
  termsError,
  withTerms = true,
}: Boxes & {
  termsError: string | undefined;
  /** False for an account that accepted the terms before. */
  withTerms?: boolean;
}) {
  const newTabId = useId();
  const termsErrorId = useId();
  return (
    <>
      {withTerms ? (
        <div className="flex flex-col gap-1.5">
          <Checkbox
            card
            checked={terms}
            onCheckedChange={(checked) => {
              onTermsChange(checked === true);
            }}
            aria-invalid={termsError === undefined ? undefined : true}
            aria-describedby={termsError === undefined ? undefined : termsErrorId}
            aria-required
            label={<LinkedText parts={termsParts} describedBy={newTabId} />}
          />
          {termsError === undefined ? null : (
            <FieldError id={termsErrorId}>{termsError}</FieldError>
          )}
          <span id={newTabId} className="sr-only">
            {t('a11y.newTab')}
          </span>
        </div>
      ) : null}
      <Checkbox
        card
        checked={promo}
        onCheckedChange={(checked) => {
          onPromoChange(checked === true);
        }}
        label={promoText}
      />
    </>
  );
}

type DetailsField = 'firstName' | 'email' | 'birthday' | 'acceptTerms';
type DetailsErrors = Partial<Record<DetailsField, string>>;

/** As the server checks it (`SaveMyEmailInput`), near enough to say so before sending. */
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function DetailsStep({
  headingRef,
  defaults,
  boxes,
  order,
  words,
  notice = null,
  onSignedOut,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  defaults: DetailsDefaults;
  boxes: Boxes;
  order: WelcomeClaimProps['order'];
  words: SignUpWords;
  /** Shown under the heading: whether Google was connected, after linking. */
  notice?: ReactNode;
  onSignedOut: () => void;
}) {
  const { restaurantSlug: restaurant } = order;
  const { emailOnly } = defaults;
  const [firstName, setFirstName] = useState(defaults.firstName);
  const [email, setEmail] = useState(defaults.email);
  const [month, setMonth] = useState(defaults.birthday?.month.toString() ?? '');
  const [day, setDay] = useState(defaults.birthday?.day.toString() ?? '');
  const [errors, setErrors] = useState<DetailsErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, startFinishing] = useTransition();
  const birthdayId = useId();

  const check = (): DetailsErrors => {
    const found: DetailsErrors = {};
    if (!EMAIL.test(email.trim())) {
      found.email = email.trim() === '' ? t('errors.required') : t('welcome.emailInvalid');
    }
    if (emailOnly) return found;
    if (firstName.trim() === '') found.firstName = t('errors.required');
    if ((month === '') !== (day === '')) found.birthday = t('errors.required');
    else if (
      month !== '' &&
      Number(day) > new Date(Date.UTC(2000, Number(month), 0)).getUTCDate()
    ) {
      found.birthday = t('welcome.birthdayInvalid');
    }
    if (!boxes.terms) found.acceptTerms = t('welcome.termsRequired');
    return found;
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = check();
    setErrors(found);
    setFailure(null);
    if (busy || Object.keys(found).length > 0) return;
    // A transition, as the action answers by opening the order's page.
    startFinishing(async () => {
      const result = await finishClaimAction({
        order,
        promoConsent: boxes.promo,
        emailOnly,
        details: emailOnly
          ? { email: email.trim() }
          : {
              firstName: firstName.trim(),
              email: email.trim(),
              birthday: month === '' ? null : { month: Number(month), day: Number(day) },
              acceptTerms: boxes.terms,
            },
      });
      track('welcome_failed', { restaurant, step: 'finish', error: result.error });
      if (result.error === 'session_expired') {
        onSignedOut();
        return;
      }
      const fields = result.fields ?? [];
      if (result.error === 'invalid' && fields.length > 0) {
        setErrors({
          ...(fields.includes('firstName') ? { firstName: t('errors.required') } : {}),
          ...(fields.includes('email') ? { email: t('welcome.emailInvalid') } : {}),
          ...(fields.includes('birthday') ? { birthday: t('welcome.birthdayInvalid') } : {}),
          ...(fields.includes('acceptTerms') ? { acceptTerms: t('welcome.termsRequired') } : {}),
        });
        return;
      }
      setFailure(t('errors.generic'));
    });
  };

  return (
    <section className="flex flex-col gap-5" aria-labelledby={STEP_TITLE_ID}>
      <StepHeading
        headingRef={headingRef}
        title={emailOnly ? words.emailTitle : t('welcome.detailsTitle')}
        body={emailOnly ? words.emailBody : t('welcome.detailsBody')}
      />
      {notice}
      {failure === null ? null : <Banner tone="danger" title={failure} />}
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        {emailOnly ? null : (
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
        )}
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
        {emailOnly ? null : (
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
        )}
        <BoxFields {...boxes} termsError={errors.acceptTerms} withTerms={!emailOnly} />
        <Button type="submit" size="lg" fullWidth loading={busy}>
          {words.finish}
        </Button>
      </form>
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

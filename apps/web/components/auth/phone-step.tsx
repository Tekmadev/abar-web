'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { type RefObject, type SubmitEvent, useState } from 'react';

import { BannerBase } from '@/components/ui/banner-base';
import { ButtonBase } from '@/components/ui/button-base';
import { buttonVariants } from '@/components/ui/button-variants';
import { PhoneInputBase } from '@/components/ui/phone-input-base';
import { usePageLive } from '@/components/ui/typed-before-hydration';

import { useRobotCheck } from './robot-check';
import { authMessage, type SendCode, STEP_TITLE_ID, StepHeading } from './sign-in-step';

/**
 * The number a code goes to. Made of the kit's light parts (field-base.tsx), without the class
 * merging, because it is the first thing on a page with a tight JavaScript budget
 * (`/delete-account`).
 */
export function PhoneStep({
  headingRef,
  title,
  notice,
  digits,
  e164,
  onDigits,
  onStart,
  sendCode,
  onSent,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  title: string | undefined;
  notice: string | null;
  digits: string;
  e164: string | undefined;
  onDigits: (digits: string, e164: string | undefined) => void;
  /** Someone starts on the field: time to load what comes next. */
  onStart: () => void;
  sendCode: SendCode;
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
    const result = await sendCode({ phone: e164, robotToken: await robot.ask() });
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
      {notice === null ? null : <BannerBase tone="warning" title={notice} />}
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <PhoneInputBase
          label={t('fields.mobileNumber')}
          prefixText={t('fields.countryCodeCanada')}
          value={digits}
          onValueChange={onDigits}
          onFocus={() => {
            robot.prepare();
            onStart();
          }}
          hint={t('fields.mobileNumberHint')}
          error={error}
          autoComplete="tel-national"
          required
        />
        {robot.box}
        <ButtonBase
          type="submit"
          className={buttonVariants({ size: 'lg', fullWidth: true })}
          loading={busy}
          loadingLabel={t('a11y.loading')}
          disabled={!live || busy}
        >
          {t('signIn.sendCode')}
        </ButtonBase>
      </form>
    </section>
  );
}

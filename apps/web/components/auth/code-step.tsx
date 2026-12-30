'use client';

import { t, tPlural } from '@tekmadev/abar-shared/copy';
import { formatNanp } from '@tekmadev/abar-shared/phone';
import { type RefObject, useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { CodeInput } from '@/components/ui/code-input';
import { TextButton } from '@/components/ui/text-button';
import { useResendWait } from '@/components/ui/use-resend-wait';

import { useRobotCheck } from './robot-check';
import {
  authMessage,
  type Refused,
  type SendCode,
  STEP_TITLE_ID,
  StepHeading,
} from './sign-in-step';

export interface CodeStepProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  phone: string;
  digits: string;
  onBack: () => void;
  sendCode: SendCode;
  /** Checks the code. When it is right, whoever checks it moves on from this step. */
  verify: (code: string) => Promise<{ ok: true } | Refused>;
}

/** The texted code, sent off by itself once it is complete. */
export function CodeStep({ headingRef, phone, digits, onBack, sendCode, verify }: CodeStepProps) {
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

  const submit = async (value: string) => {
    if (busy || value.length < 6) return;
    setBusy(true);
    setError(undefined);
    const result = await verify(value);
    if (result.ok) return;
    setBusy(false);
    setError(authMessage(result.error));
  };

  const resend = async () => {
    if (resending) return;
    setStatus('');
    setError(undefined);
    setResending(true);
    const result = await sendCode({ phone, robotToken: await robot.ask() });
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
          void submit(code);
        }}
        className="flex flex-col gap-4"
      >
        <CodeInput
          ref={inputRef}
          value={code}
          onValueChange={setCode}
          onComplete={(value) => void submit(value)}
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

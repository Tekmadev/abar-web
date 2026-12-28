'use client';

import { lazy, Suspense, useEffect, useRef, useState } from 'react';

import { PhoneStep } from './phone-step';
import type { Refused, SendCode } from './sign-in-step';

// The code step comes once somebody has a code to type; it loads while they type their number.
const loadCodeStep = () => import('./code-step');
const CodeStep = lazy(() => loadCodeStep().then((module) => ({ default: module.CodeStep })));

function preloadCodeStep() {
  // Offline: it is loaded again when it is needed.
  loadCodeStep().catch(() => undefined);
}

export interface PhoneSignInProps<Verified extends { ok: true }> {
  /** Over the phone field; leave it out when the page's own heading says it. */
  phoneTitle?: string;
  /** Why someone is back at the number, such as a sign-in that ended. */
  notice?: string | null;
  /** The person came here from another step of the page: the heading takes the focus. */
  focusOnShow?: boolean;
  sendCode: SendCode;
  /** The server action that checks a code, and what it answers when the code is right. */
  verifyCode: (input: { phone: string; code: string }) => Promise<Verified | Refused>;
  onVerified: (answer: Verified, phone: string) => void;
}

/** Signing in with a texted code, in two steps: the number, then the code. */
export function PhoneSignIn<Verified extends { ok: true }>({
  phoneTitle,
  notice = null,
  focusOnShow = false,
  sendCode,
  verifyCode,
  onVerified,
}: PhoneSignInProps<Verified>) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [phone, setPhone] = useState<{ digits: string; e164?: string }>({ digits: '' });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(focusOnShow);
  useEffect(() => {
    // Not on arrival: the page's own heading comes first then.
    if (moveFocus.current && sentTo === null) headingRef.current?.focus();
    moveFocus.current = true;
  }, [sentTo]);

  if (sentTo === null) {
    return (
      <PhoneStep
        headingRef={headingRef}
        title={phoneTitle}
        notice={notice}
        digits={phone.digits}
        e164={phone.e164}
        onDigits={(digits, e164) => {
          setPhone({ digits, e164 });
        }}
        onStart={preloadCodeStep}
        sendCode={sendCode}
        onSent={setSentTo}
      />
    );
  }
  return (
    <Suspense fallback={null}>
      <CodeStep
        headingRef={headingRef}
        phone={sentTo}
        digits={phone.digits}
        onBack={() => {
          setSentTo(null);
        }}
        sendCode={sendCode}
        verify={async (code) => {
          const answer = await verifyCode({ phone: sentTo, code });
          if (answer.ok) onVerified(answer, sentTo);
          return answer;
        }}
      />
    </Suspense>
  );
}

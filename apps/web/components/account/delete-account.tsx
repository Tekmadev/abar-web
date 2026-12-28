'use client';

import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';

import { PhoneSignIn } from '@/components/auth/phone-sign-in';
import { sendDeletionCodeAction, verifyDeletionCodeAction } from '@/lib/account/deletion-actions';
import type { DeletionStep } from '@/lib/account/deletion-flow';

import { Title } from './deletion-title';

// Nobody needs the other steps, or their words, before a code is on its way.
const loadSteps = () => import('./deletion-steps');
const DeletionSteps = lazy(() => loadSteps().then((module) => ({ default: module.DeletionSteps })));

export interface DeleteAccountProps {
  /** The first step's words, from the server: their catalogue loads with the other steps. */
  words: { title: string; body: string; signInAgain: string };
  /** What goes and what stays, beside the steps while there is still something to decide. */
  facts: ReactNode;
  /** For whoever cannot get a code, under the number. */
  help: ReactNode;
  /** Where to write to Abar. */
  email: string;
}

/**
 * Deleting an account without the app: the number, its texted code, then one question with what the
 * account still has. One thing per screen, with its own title, which takes the focus when it
 * changes. Nothing is deleted before the red button.
 */
export function DeleteAccount({ words, facts, help, email }: DeleteAccountProps) {
  const [confirmed, setConfirmed] = useState<{ phone: string; first: DeletionStep } | null>(null);
  /** Back at the number, because the code is too long ago. */
  const [timedOut, setTimedOut] = useState(false);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current && confirmed === null) headingRef.current?.focus();
    arrived.current = true;
  }, [confirmed]);

  return (
    <main
      id="main"
      className="mx-auto grid w-full max-w-4xl grid-cols-1 gap-x-16 gap-y-10 px-screen py-10 lg:grid-cols-2 lg:items-start"
    >
      {confirmed === null ? (
        <>
          <div className="flex w-full max-w-phone flex-col gap-6">
            <Title headingRef={headingRef} title={words.title} body={words.body} />
            <PhoneSignIn
              notice={timedOut ? words.signInAgain : null}
              sendCode={(input) => {
                // Offline: they are loaded again when they are needed.
                loadSteps().catch(() => undefined);
                return sendDeletionCodeAction(input);
              }}
              verifyCode={verifyDeletionCodeAction}
              onVerified={({ next }, phone) => {
                setConfirmed({ phone, first: next });
              }}
            />
            {help}
          </div>
          {facts}
        </>
      ) : (
        <Suspense fallback={null}>
          <DeletionSteps
            {...confirmed}
            facts={facts}
            email={email}
            onSignIn={(why) => {
              setTimedOut(why.timedOut);
              setConfirmed(null);
            }}
          />
        </Suspense>
      )}
    </main>
  );
}

import { t } from '@tekmadev/abar-shared/copy';
import type { ReactNode, RefObject } from 'react';

import type { AuthError } from '@/lib/auth/gotrue';

// What the two steps of `PhoneSignIn` share.

/** The id of the current step's heading, for the section it names. */
export const STEP_TITLE_ID = 'phone-sign-in-step';

export function authMessage(error: AuthError): string {
  return error === 'phone_exists' ? t('errors.generic') : t(`signInError.${error}`);
}

export interface Refused {
  ok: false;
  error: AuthError;
}

/** The server action that texts a code (lib/auth/code-request.ts). */
export type SendCode = (input: {
  phone: string;
  robotToken: string | undefined;
}) => Promise<{ ok: true } | Refused>;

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

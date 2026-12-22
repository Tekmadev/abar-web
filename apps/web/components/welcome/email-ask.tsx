'use client';

import { CircleCheck } from 'lucide-react';
import { useActionState, useEffect, useId, useRef } from 'react';

import { ButtonBase } from '@/components/ui/button-base';
import { buttonVariants } from '@/components/ui/button-variants';
import { controlClasses, describedBy, FieldBase } from '@/components/ui/field-base';
import { track } from '@/lib/analytics/client';
import { saveEmailAction } from '@/lib/welcome/actions';
import type { EmailState } from '@/lib/welcome/flow';

export interface EmailAskText {
  label: string;
  hint: string;
  save: string;
  saving: string;
  /** With `{email}` where the saved address goes. */
  saved: string;
  invalid: string;
  failed: string;
}

export interface EmailAskViewProps {
  text: EmailAskText;
  state: EmailState;
  pending?: boolean;
  action?: (formData: FormData) => void;
}

/**
 * The email form's look in each of its states, without the server action, so the gallery can show
 * them. Its words come from the server: this page's script budget has no room for the catalogue.
 */
export function EmailAskView({ text, state, pending = false, action }: EmailAskViewProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const saved = useRef<HTMLParagraphElement>(null);
  const shown = useRef(state);

  // The answer to what was just sent gets the focus: the form is gone once the email is saved.
  useEffect(() => {
    if (shown.current === state) return;
    shown.current = state;
    if (state.status === 'saved') saved.current?.focus();
    else if (state.status === 'failed') input.current?.focus();
  }, [state]);

  if (state.status === 'saved') {
    return (
      <p
        ref={saved}
        role="status"
        tabIndex={-1}
        className="flex items-start gap-2 border-t border-line pt-6 text-body text-ink focus-visible:outline-none"
      >
        <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
        <span className="min-w-0 break-words">
          {text.saved.replace('{email}', () => state.email)}
        </span>
      </p>
    );
  }

  const error =
    state.status === 'failed'
      ? state.error === 'invalid'
        ? text.invalid
        : text.failed
      : undefined;
  return (
    <form action={action} noValidate className="border-t border-line pt-6">
      <FieldBase label={text.label} htmlFor={id} hint={text.hint} error={error}>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            id={id}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={254}
            // React empties a form once its action has answered: what was typed comes back.
            defaultValue={state.status === 'failed' ? state.email : ''}
            aria-invalid={error === undefined ? undefined : true}
            aria-describedby={describedBy(id, { hint: text.hint, error })}
            // With large text the button goes to the next line, or no address would fit.
            className={`${controlClasses} min-w-0 flex-1 large-text:basis-full`}
          />
          <ButtonBase
            type="submit"
            loading={pending}
            loadingLabel={text.saving}
            className={buttonVariants({ variant: 'secondary' })}
          >
            {text.save}
          </ButtonBase>
        </div>
      </FieldBase>
    </form>
  );
}

/**
 * Under a gift just claimed: leaving an email, for a guest without one. It is optional, and never
 * stands between a guest and the gift (Shajeed, 2026-12-22). `known`: the account has an email
 * already, so there is nothing to ask; what was just saved still shows.
 */
export function EmailAsk({
  text,
  known,
  restaurant,
}: {
  text: EmailAskText;
  known: boolean;
  restaurant: string;
}) {
  const [state, action, pending] = useActionState<EmailState, FormData>(saveEmailAction, {
    status: 'idle',
  });
  const { status } = state;
  useEffect(() => {
    if (status === 'saved') track('welcome_email_saved', { restaurant });
  }, [status, restaurant]);

  if (known && status === 'idle') return null;
  return <EmailAskView text={text} state={state} pending={pending} action={action} />;
}

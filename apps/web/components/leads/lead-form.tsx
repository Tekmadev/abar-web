'use client';

import {
  type SubmitEvent,
  useActionState,
  useEffect,
  useRef,
  useState,
  useTransition,
} from 'react';

import { submitLeadAction } from '@/lib/leads/action';
import {
  initialLeadFormState,
  LEAD_FIELDS,
  LEAD_FORM_ANCHOR,
  LEAD_FORM_NAMES,
} from '@/lib/leads/state';
import type { LeadFormText } from '@/lib/leads/text';

import { LeadFormView, type LeadFormViewState } from './lead-form-view';

export interface LeadFormProps {
  /** Every string the form shows (`leadFormText()`, called on the server). */
  text: LeadFormText;
  consent: { invite: string; news: string };
  labelledBy?: string;
}

/** Milliseconds on the browser's clock, the same one `performance.timeOrigin` uses. */
function browserNow() {
  return Math.round(performance.timeOrigin + performance.now());
}

/**
 * The restaurant pre-sign-up form, connected to its server action.
 *
 * Without JavaScript the form posts to the action and the page comes back with the result
 * (`useActionState`), scrolled to the form's section: the permalink is that section's anchor,
 * so the browser lands on the result instead of the top of the page. With JavaScript the
 * submit is handled here: an offline browser gets a message instead of a lost request, a
 * failed request keeps what was typed, a second click waits for the first, and focus moves to
 * the result.
 */
export function LeadForm({ text, consent, labelledBy }: LeadFormProps) {
  const [actionState, formAction] = useActionState(
    submitLeadAction,
    initialLeadFormState,
    `#${LEAD_FORM_ANCHOR}`,
  );
  const [clientState, setClientState] = useState<LeadFormViewState>();
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const startedAtRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const state = clientState ?? actionState;

  useEffect(() => {
    // When the page started loading, not this moment: someone may have typed before the
    // scripts arrived, and must not look like a bot.
    if (startedAtRef.current)
      startedAtRef.current.value = String(Math.round(performance.timeOrigin));
  }, []);

  useEffect(() => {
    if (state.status === 'idle') return;
    if (state.status === 'invalid') {
      const first = LEAD_FIELDS.find((field) => state.fieldErrors[field] !== undefined);
      const control = formRef.current?.querySelector<HTMLElement>(`[name="${first ?? ''}"]`);
      if (control) {
        control.focus();
        return;
      }
    }
    messageRef.current?.focus();
  }, [state]);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!navigator.onLine) {
      setClientState({ status: 'offline' });
      return;
    }
    const formData = new FormData(event.currentTarget);
    if (formData.get(LEAD_FORM_NAMES.startedAt)) {
      formData.set(LEAD_FORM_NAMES.submittedAt, String(browserNow()));
    }
    startTransition(async () => {
      let next: LeadFormViewState;
      try {
        next = await submitLeadAction(initialLeadFormState, formData);
      } catch {
        // The request failed on the way (connection lost, server unreachable).
        next = { status: 'error' };
      }
      startTransition(() => {
        setClientState(next);
      });
    });
  }

  return (
    <LeadFormView
      text={text}
      consent={consent}
      state={state}
      pending={pending}
      action={formAction}
      onSubmit={handleSubmit}
      formRef={formRef}
      startedAtRef={startedAtRef}
      messageRef={messageRef}
      labelledBy={labelledBy}
    />
  );
}

'use client';

import {
  type SubmitEvent,
  type ToggleEvent,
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
 * Whether the person has acted on the page: `now` for an action a moment ago (the click or key
 * that opened the form), otherwise at any time since it loaded. Browsers also open a <details>
 * by themselves, for find-in-page and for links to a piece of text (`#:~:text=`), and the form
 * must not take focus then. A browser that cannot tell counts as yes.
 */
function personActed(when: 'now' | 'ever'): boolean {
  const activation = (navigator as Partial<Navigator>).userActivation;
  if (activation === undefined) return true;
  return when === 'now' ? activation.isActive : activation.hasBeenActive;
}

/**
 * Takes the person who just opened the form to its first field, where screen readers announce
 * the form and the field. Never moves focus they have already put somewhere else.
 */
function focusFirstField(details: HTMLDetailsElement | null, form: HTMLFormElement | null) {
  const active = document.activeElement;
  const onButton = active !== null && active === details?.querySelector('summary');
  if (active !== null && active !== document.body && !onButton) return;
  form?.querySelector<HTMLElement>(`[name="${LEAD_FIELDS[0]}"]`)?.focus();
}

/**
 * True when the browser put back what the person had typed or ticked: after Back (without the
 * back-forward cache) or a reload, the values return but the form comes back closed.
 */
function hasRestoredInput(form: HTMLFormElement | null): boolean {
  if (!form) return false;
  return [...form.elements].some((element) => {
    if (!(element instanceof HTMLInputElement) || element.type === 'hidden') return false;
    return element.type === 'checkbox'
      ? element.checked !== element.defaultChecked
      : element.value !== element.defaultValue;
  });
}

/**
 * The restaurant pre-sign-up form, connected to its server action.
 *
 * Without JavaScript the form posts to the action and the page comes back with the result
 * (`useActionState`), scrolled to the form's section: the permalink is that section's anchor,
 * so the browser lands on the result instead of the top of the page. With JavaScript the
 * submit is handled here: an offline browser gets a message instead of a lost request, a
 * failed request keeps what was typed, a second click waits for the first, and focus moves to
 * the result. Opening the form ("I'm interested") moves focus to its first field, but only when
 * the person opened it: never when the browser did, nor when it reopens the form to show what
 * the browser restored.
 */
export function LeadForm({ text, consent, labelledBy }: LeadFormProps) {
  const [actionState, formAction] = useActionState(
    submitLeadAction,
    initialLeadFormState,
    `#${LEAD_FORM_ANCHOR}`,
  );
  const [clientState, setClientState] = useState<LeadFormViewState>();
  const [pending, startTransition] = useTransition();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const startedAtRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const state = clientState ?? actionState;

  useEffect(() => {
    // What the person typed is back, but hidden behind the button: show it again, without
    // moving focus (nobody opened the form just now).
    if (detailsRef.current && !detailsRef.current.open && hasRestoredInput(formRef.current)) {
      detailsRef.current.open = true;
    }
    // When the page started loading, not this moment: someone may have typed before the
    // scripts arrived, and must not look like a bot.
    if (startedAtRef.current)
      startedAtRef.current.value = String(Math.round(performance.timeOrigin));
  }, []);

  useEffect(() => {
    if (state.status === 'idle') {
      // Opened by the person before this code arrived (the button works without it): finish
      // what opening does, unless they already moved on. Not when the browser opened it.
      if (detailsRef.current?.open && personActed('ever')) {
        focusFirstField(detailsRef.current, formRef.current);
      }
      return;
    }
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

  function handleToggle(event: ToggleEvent<HTMLDetailsElement>) {
    if (event.currentTarget.open && personActed('now')) {
      focusFirstField(event.currentTarget, formRef.current);
    }
  }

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
      onToggle={handleToggle}
      detailsRef={detailsRef}
      formRef={formRef}
      startedAtRef={startedAtRef}
      messageRef={messageRef}
      labelledBy={labelledBy}
    />
  );
}

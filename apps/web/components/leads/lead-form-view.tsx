'use client';

import { LEAD_LIMITS } from '@tekmadev/abar-shared/constants';
import { Check, ChevronDown } from 'lucide-react';
import type {
  InputEventHandler,
  ReactNode,
  Ref,
  SubmitEventHandler,
  ToggleEventHandler,
} from 'react';

import { BannerBase } from '@/components/ui/banner-base';
import { ButtonBase } from '@/components/ui/button-base';
import { buttonVariants } from '@/components/ui/button-variants';
import { FieldError, fieldIds } from '@/components/ui/field-base';
import { PhoneInputBase } from '@/components/ui/phone-input-base';
import { TextInputBase } from '@/components/ui/text-input-base';
import { LEAD_FORM_NAMES, type LeadFormState, stateValues } from '@/lib/leads/state';
import type { LeadFormText, TextPart } from '@/lib/leads/text';

// The opening-soon page loads this with the form switched on, inside a 170 KB JavaScript
// budget. So it is built from the UI kit's base parts (no tailwind-merge, no Radix), with
// native checkboxes and a native <details> to show it, and every string comes in through
// `text`: nothing here imports the copy catalogue.

/**
 * What the form shows: a server result, or a problem found in the browser (offline, or the
 * request never reached the server).
 */
export type LeadFormViewState = LeadFormState | { status: 'offline' | 'error' };

export interface LeadFormViewProps {
  /** Every string the form shows (`leadFormText()`). */
  text: LeadFormText;
  /** The consent statements, with the business details filled in. */
  consent: { invite: string; news: string };
  state: LeadFormViewState;
  /**
   * Show the form open from the start. Otherwise it opens with the "I'm interested" button,
   * or by itself when the server sent a result (the person already sent it).
   */
  defaultOpen?: boolean;
  /** The request is on its way. */
  pending?: boolean;
  action?: (formData: FormData) => void;
  onSubmit?: SubmitEventHandler<HTMLFormElement>;
  /** Called each time something in the form is typed or ticked. */
  onInput?: InputEventHandler<HTMLFormElement>;
  /** Called when the form is shown or hidden. */
  onToggle?: ToggleEventHandler<HTMLDetailsElement>;
  detailsRef?: Ref<HTMLDetailsElement>;
  formRef?: Ref<HTMLFormElement>;
  /** The hidden start time; JavaScript fills it in when the form appears. */
  startedAtRef?: Ref<HTMLInputElement>;
  /** Where focus goes when a message replaces or tops the form. */
  messageRef?: Ref<HTMLDivElement>;
  /** Id of the form's heading, which names the form. */
  labelledBy?: string;
  /** Prefix for element ids, so the gallery can show several forms at once. */
  idPrefix?: string;
}

function StatusBanner({ state, text }: { state: LeadFormViewState; text: LeadFormText }) {
  switch (state.status) {
    case 'rate_limited':
      return (
        <BannerBase tone="warning" title={text.rateLimited.title}>
          {text.rateLimited.body}
        </BannerBase>
      );
    case 'error':
      return (
        <BannerBase tone="danger" title={text.error.title}>
          {text.error.body}
        </BannerBase>
      );
    case 'offline':
      return (
        <BannerBase tone="warning" title={text.offline.title}>
          {text.offline.body}
        </BannerBase>
      );
    case 'invalid':
      return (
        <BannerBase tone="warning" title={text.invalid.title}>
          {text.invalid.body}
        </BannerBase>
      );
    default:
      return null;
  }
}

/**
 * A box in a card: a native checkbox, so it works before (and without) JavaScript. It looks
 * like the UI kit's card checkbox, and the whole card is the target.
 */
function CheckboxCard({
  id,
  name,
  children,
  defaultChecked,
  required,
  error,
}: {
  id: string;
  name: string;
  children: ReactNode;
  defaultChecked?: boolean;
  required?: boolean;
  error?: string;
}) {
  const errorId = fieldIds(id).error;
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="flex min-h-touch cursor-pointer items-start gap-3 rounded-card bg-surface p-3.5 ring-line"
      >
        <span className="relative mt-px flex size-6 shrink-0">
          <input
            id={id}
            type="checkbox"
            name={name}
            defaultChecked={defaultChecked}
            required={required}
            // Always set: left out, Chromium falls back to the box's native validity, and reads
            // a required, unticked box as "invalid" before the person has sent anything.
            aria-invalid={error !== undefined}
            aria-describedby={error ? errorId : undefined}
            className={[
              'peer size-6 shrink-0 cursor-pointer appearance-none rounded-checkbox bg-surface ring-line-strong',
              'transition-colors duration-(--abar-duration-fast) ease-move',
              'checked:bg-ink checked:ring-0 focus-visible:focus-ring aria-invalid:ring-danger',
              'forced-colors:appearance-auto',
            ].join(' ')}
          />
          <Check
            aria-hidden="true"
            strokeWidth={3}
            className="pointer-events-none absolute top-1 left-1 hidden size-4 text-surface peer-checked:block"
          />
        </span>
        <span className="pt-px text-small text-ink">{children}</span>
      </label>
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
    </div>
  );
}

/**
 * A sentence with links that open in a new tab, so the form stays as the person left it. Each
 * link says so to screen readers through `describedBy`, which keeps the words out of the name
 * of the box the sentence labels.
 */
function LinkedText({ parts, describedBy }: { parts: TextPart[]; describedBy: string }) {
  return parts.map((part) =>
    part.href === undefined ? (
      part.text
    ) : (
      <a
        key={part.href}
        href={part.href}
        target="_blank"
        // noopener: the new tab cannot reach this page. noreferrer as well, which the lint
        // rule asks of every link whose address is not written in place.
        rel="noopener noreferrer"
        aria-describedby={describedBy}
        className="rounded-checkbox font-semibold text-ink underline underline-offset-2 focus-visible:focus-ring"
      >
        {part.text}
      </a>
    ),
  );
}

/** The button that shows the form, styled as the kit's large button. */
const revealClasses = [
  buttonVariants({ size: 'lg', fullWidth: true }),
  'cursor-pointer list-none [&::-webkit-details-marker]:hidden',
  // Once the form is open it steps back, so the form's own button leads.
  'group-open:bg-surface group-open:text-ink group-open:ring-line-strong',
  'group-open:hover:bg-sunken group-open:hover:opacity-100',
].join(' ');

/**
 * The restaurant pre-sign-up form in each of its states. It holds no logic: `LeadForm`
 * connects it to the server, and the component gallery shows every state.
 *
 * The form sits in a native `<details>`, behind an "I'm interested" button (its `<summary>`):
 * it opens without JavaScript, tells screen readers whether it is expanded, works with Enter
 * and Space, and opens by itself when the browser finds text in it. It is open whenever the
 * server sent a result, so a person who sent it without JavaScript lands on the answer.
 */
export function LeadFormView({
  text,
  consent,
  state,
  defaultOpen = false,
  pending = false,
  action,
  onSubmit,
  onInput,
  onToggle,
  detailsRef,
  formRef,
  startedAtRef,
  messageRef,
  labelledBy,
  idPrefix = 'lead',
}: LeadFormViewProps) {
  if (state.status === 'success') {
    return (
      <div
        ref={messageRef}
        tabIndex={-1}
        className="flex flex-col gap-2 rounded-card bg-success-soft p-5 text-ink focus-visible:focus-ring"
      >
        <h3 className="font-heading text-h3">{text.success.title}</h3>
        <p className="text-body">{text.success.body}</p>
      </div>
    );
  }

  const values = stateValues(state);
  const fieldErrors = state.status === 'invalid' ? state.fieldErrors : {};
  const error = (field: keyof typeof fieldErrors) => {
    const key = fieldErrors[field];
    return key === undefined ? undefined : text.errors[key];
  };
  const consentId = `${idPrefix}-consent`;
  const newTabId = `${idPrefix}-new-tab`;

  return (
    <details
      ref={detailsRef}
      open={defaultOpen || state.status !== 'idle'}
      onToggle={onToggle}
      // The person may open it before the page's scripts arrive. React keeps what they did.
      suppressHydrationWarning
      className="group"
    >
      <summary className={revealClasses}>
        {text.reveal}
        <ChevronDown
          aria-hidden="true"
          className="size-5 shrink-0 transition-transform duration-(--abar-duration-fast) ease-move group-open:rotate-180"
        />
      </summary>

      <form
        ref={formRef}
        action={action}
        onSubmit={onSubmit}
        onInput={onInput}
        noValidate
        aria-labelledby={labelledBy}
        aria-busy={pending || undefined}
        className="mt-5 flex flex-col gap-5"
      >
        {/* Every message sits at the top of the form: without JavaScript the page comes back
            scrolled to the form's section, so the message is the first thing on screen. */}
        <div
          ref={messageRef}
          tabIndex={-1}
          className="rounded-card empty:hidden focus-visible:focus-ring"
        >
          <StatusBanner state={state} text={text} />
        </div>

        <TextInputBase
          id={`${idPrefix}-restaurant-name`}
          name="restaurantName"
          label={text.restaurantName}
          autoComplete="organization"
          required
          maxLength={LEAD_LIMITS.restaurantName}
          defaultValue={values?.restaurantName}
          error={error('restaurantName')}
        />
        <TextInputBase
          id={`${idPrefix}-contact-name`}
          name="contactName"
          label={text.contactName}
          autoComplete="name"
          required
          maxLength={LEAD_LIMITS.contactName}
          defaultValue={values?.contactName}
          error={error('contactName')}
        />
        <TextInputBase
          id={`${idPrefix}-email`}
          name="email"
          type="email"
          label={text.email}
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={LEAD_LIMITS.email}
          defaultValue={values?.email}
          error={error('email')}
        />
        <PhoneInputBase
          id={`${idPrefix}-phone`}
          name="phone"
          label={text.phone}
          prefixText={text.phonePrefix}
          hint={text.phoneHint}
          optionalText={text.optional}
          defaultValue={values?.phone}
          error={error('phone')}
        />
        <TextInputBase
          id={`${idPrefix}-city`}
          name="city"
          label={text.city}
          hint={text.cityHint}
          optionalText={text.optional}
          autoComplete="address-level2"
          maxLength={LEAD_LIMITS.city}
          defaultValue={values?.city}
          error={error('city')}
        />

        {/* For bots only: hidden from people and screen readers, never in the tab order. */}
        <div aria-hidden="true" className="sr-only">
          <label htmlFor={`${idPrefix}-website`}>{text.honeypot}</label>
          <input
            id={`${idPrefix}-website`}
            type="text"
            name={LEAD_FORM_NAMES.honeypot}
            tabIndex={-1}
            autoComplete="off"
            defaultValue=""
          />
        </div>
        {/* No value or defaultValue: React then never writes this input's value attribute, which
            for a hidden input is its value, so the time JavaScript sets survives every render. */}
        <input ref={startedAtRef} type="hidden" name={LEAD_FORM_NAMES.startedAt} />

        <div className="flex flex-col gap-3">
          <CheckboxCard
            id={`${idPrefix}-accept-terms`}
            name="acceptTerms"
            required
            defaultChecked={values?.acceptTerms}
            error={error('acceptTerms')}
          >
            <LinkedText parts={text.acceptTerms} describedBy={newTabId} />
          </CheckboxCard>
          <CheckboxCard
            id={`${idPrefix}-news`}
            name={LEAD_FORM_NAMES.newsOptIn}
            defaultChecked={values?.newsOptIn}
          >
            {consent.news}
          </CheckboxCard>
          {/* Read out after each link's name; hidden, so it is never read on its own. */}
          <span id={newTabId} hidden>
            {text.newTab}
          </span>
        </div>

        <div className="flex flex-col gap-4">
          <p id={consentId} className="text-small text-muted">
            {consent.invite}
          </p>
          <ButtonBase
            type="submit"
            className={buttonVariants({ size: 'lg', fullWidth: true })}
            loading={pending}
            loadingLabel={text.loading}
            aria-describedby={consentId}
          >
            {text.submit}
          </ButtonBase>
          <p role="status" className="sr-only">
            {pending ? text.submitting : ''}
          </p>
        </div>
      </form>
    </details>
  );
}

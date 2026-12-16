'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { useActionState, useEffect, useRef } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { TextInput } from '@/components/ui/text-input';
import { enterTeamAccessAction } from '@/lib/access/action';
import {
  TEAM_ACCESS_CODE_MAX,
  TEAM_ACCESS_DAYS,
  TEAM_ACCESS_FIELD,
  TEAM_ACCESS_IDLE,
  type TeamAccessFormState,
} from '@/lib/access/state';

export interface TeamAccessFormViewProps {
  state: TeamAccessFormState;
  /** The code is on its way. */
  pending?: boolean;
  action?: (formData: FormData) => void;
}

/**
 * The team access form at /access: one password field, so a password manager can keep the code.
 * After each answer, focus goes back to the field, which React has emptied. The page streams it
 * in after reading the cookie, so it needs JavaScript, unlike the public lead form: only the Abar
 * team uses it.
 */
export function TeamAccessFormView({ state, pending = false, action }: TeamAccessFormViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state.status !== 'idle') inputRef.current?.focus();
  }, [state]);

  const fieldError =
    state.status === 'wrong'
      ? tStaff('access.wrong')
      : state.status === 'empty'
        ? t('errors.required')
        : undefined;

  return (
    <form action={action} className="flex flex-col gap-5">
      <p className="text-body text-muted">{tStaff('access.body', { days: TEAM_ACCESS_DAYS })}</p>
      {state.status === 'rate_limited' ? (
        <Banner tone="warning" title={tStaff('access.rateLimitedTitle')}>
          {tStaff('access.rateLimitedBody')}
        </Banner>
      ) : null}
      {state.status === 'off' ? <Banner tone="info" title={tStaff('access.off')} /> : null}
      {state.status === 'error' ? <Banner tone="danger" title={t('errors.generic')} /> : null}
      <TextInput
        ref={inputRef}
        name={TEAM_ACCESS_FIELD}
        type="password"
        label={tStaff('access.codeLabel')}
        autoComplete="current-password"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
        maxLength={TEAM_ACCESS_CODE_MAX}
        error={fieldError}
      />
      <Button type="submit" fullWidth loading={pending}>
        {tStaff('access.submit')}
      </Button>
    </form>
  );
}

/** The form wired to its server action. */
export function TeamAccessForm() {
  const [state, action, pending] = useActionState(enterTeamAccessAction, TEAM_ACCESS_IDLE);
  return <TeamAccessFormView state={state} pending={pending} action={action} />;
}

'use client';

import {
  tAccountDeletion,
  tAccountDeletionPlural,
} from '@tekmadev/abar-shared/copy/account-deletion';
import { formatNanp } from '@tekmadev/abar-shared/phone';
import type { AccountDeletion } from '@tekmadev/abar-shared/schemas';
import { CircleCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  checkDeletionAction,
  deleteAccountAction,
  keepAccountAction,
} from '@/lib/account/deletion-actions';
import type { BackToNumber, DeletionStep } from '@/lib/account/deletion-flow';
import { track } from '@/lib/analytics/client';

import { Title } from './deletion-title';

type Step = DeletionStep | { step: 'done' };
type Busy = 'delete' | 'check' | 'keep' | null;

export interface DeletionStepsProps {
  /** Where the code led. */
  first: DeletionStep;
  /** The number that was confirmed. */
  phone: string;
  /** What goes and what stays, beside the last question. */
  facts: ReactNode;
  /** Where to write to Abar. */
  email: string;
  /** Back to the number: another one, or the same because its code is too long ago. */
  onSignIn: (why: { timedOut: boolean }) => void;
}

/** What comes after the code: one question with what the account still has, or why it has to wait. */
export function DeletionSteps({ first, phone, facts, email, onSignIn }: DeletionStepsProps) {
  const router = useRouter();
  const [now, setNow] = useState<Step>(first);
  const [busy, setBusy] = useState<Busy>(null);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState('');

  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Not when "Check again" answers the same.
    headingRef.current?.focus();
  }, [now.step]);

  const go = (next: Step | BackToNumber) => {
    if (next.step === 'number') onSignIn({ timedOut: true });
    else setNow(next);
  };

  /** Runs an action with its button busy. Offline counts as failed. */
  const run = async (
    which: Exclude<Busy, null | 'keep'>,
    action: () => Promise<{ ok: true; next: Step | BackToNumber } | { ok: false }>,
  ) => {
    if (busy !== null) return null;
    setBusy(which);
    setFailed(false);
    setStatus('');
    const result = await action().catch(() => ({ ok: false }) as const);
    setBusy(null);
    if (result.ok) return result.next;
    setFailed(true);
    return null;
  };

  const remove = async () => {
    const next = await run('delete', deleteAccountAction);
    if (next === null) return;
    if (next.step === 'done') track('account_deleted', {});
    go(next);
  };

  const check = async () => {
    const next = await run('check', checkDeletionAction);
    if (next === null) return;
    if (next.step === 'blocked') setStatus(tAccountDeletion('blocked.still'));
    go(next);
  };

  const keep = async () => {
    if (busy !== null) return;
    setBusy('keep');
    // The sign-in ends by itself in ten minutes: leave in any case.
    await keepAccountAction().catch(() => undefined);
    router.push('/');
  };

  const keepButton = (
    <Button
      variant="secondary"
      size="lg"
      fullWidth
      loading={busy === 'keep'}
      disabled={busy !== null}
      onClick={() => void keep()}
    >
      {tAccountDeletion('confirm.keep')}
    </Button>
  );
  const problem = failed ? <Banner tone="danger" title={tAccountDeletion('failed')} /> : null;

  return (
    <>
      <div className="flex w-full max-w-phone flex-col gap-6">
        {now.step === 'confirm' ? (
          <>
            <Title
              headingRef={headingRef}
              title={tAccountDeletion('confirm.title')}
              body={<WhichAccount phone={phone} />}
            />
            <Losses {...now.account} />
            {problem}
            <div className="flex flex-col gap-3">
              <Button
                variant="destructive"
                size="lg"
                fullWidth
                loading={busy === 'delete'}
                disabled={busy !== null}
                onClick={() => void remove()}
              >
                {tAccountDeletion('confirm.delete')}
              </Button>
              {keepButton}
            </div>
          </>
        ) : null}
        {now.step === 'blocked' ? (
          <>
            <Title
              headingRef={headingRef}
              title={tAccountDeletion(`blocked.${now.reason}.title`)}
              body={
                now.reason === 'restaurant'
                  ? tAccountDeletion('blocked.restaurant.body', { email })
                  : tAccountDeletion(`blocked.${now.reason}.body`)
              }
            />
            {problem}
            <div className="flex flex-col gap-3">
              {/* The other two take longer than this page keeps the sign-in. */}
              {now.reason === 'order_open' || now.reason === 'group_open' ? (
                <Button
                  size="lg"
                  fullWidth
                  loading={busy === 'check'}
                  disabled={busy !== null}
                  onClick={() => void check()}
                >
                  {tAccountDeletion('blocked.again')}
                </Button>
              ) : null}
              {keepButton}
              <p role="status" className="text-small text-muted">
                {status}
              </p>
            </div>
          </>
        ) : null}
        {now.step === 'none' ? (
          <>
            <Title
              headingRef={headingRef}
              title={tAccountDeletion('none.title')}
              body={tAccountDeletion('none.body')}
            />
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              onClick={() => {
                onSignIn({ timedOut: false });
              }}
            >
              {tAccountDeletion('none.again')}
            </Button>
          </>
        ) : null}
        {now.step === 'done' ? (
          <Title
            headingRef={headingRef}
            icon={
              <CircleCheck aria-hidden="true" className="size-10 text-success" strokeWidth={2.25} />
            }
            title={tAccountDeletion('done.title')}
            body={tAccountDeletion('done.body')}
          />
        ) : null}
      </div>
      {now.step === 'confirm' ? facts : null}
    </>
  );
}

/** Marks where the number goes in the sentence; never part of the copy itself. */
const NUMBER = '\u0000';

/** The sentence with the number that was confirmed, which stands out and stays in one piece. */
function WhichAccount({ phone }: { phone: string }) {
  const [before, after] = tAccountDeletion('confirm.body', { phone: NUMBER }).split(NUMBER);
  return (
    <>
      {before}
      <span className="font-semibold whitespace-nowrap text-ink">+1 {formatNanp(phone)}</span>
      {after}
    </>
  );
}

/** What the account still has, or nothing at all when that is nothing. */
function Losses({
  rewards,
  restaurants_with_points: restaurants,
}: Pick<AccountDeletion, 'rewards' | 'restaurants_with_points'>) {
  if (rewards === 0 && restaurants === 0) return null;
  return (
    <Card variant="sunken" className="flex flex-col gap-2">
      <p className="text-body text-ink">{tAccountDeletion('confirm.lose')}</p>
      <ul className="flex flex-col gap-1 text-body font-semibold text-ink">
        {rewards === 0 ? null : <li>{tAccountDeletionPlural('confirm.rewards', rewards)}</li>}
        {restaurants === 0 ? null : (
          <li>{tAccountDeletionPlural('confirm.points', restaurants)}</li>
        )}
      </ul>
    </Card>
  );
}

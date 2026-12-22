'use client';

import {
  ACCOUNT_CODE_LENGTH,
  BILL_UNDO_MINUTES,
  MAX_BILL_CENTS,
  REWARD_CODE_LENGTH,
  STAFF_PIN_MAX_LENGTH,
  STAFF_PIN_MIN_LENGTH,
  STAFF_UNLOCK_MINUTES,
} from '@tekmadev/abar-shared/constants';
import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import type {
  BillReceipt,
  RedeemingStaff,
  RedeemScreen,
  RedemptionActivity,
  RewardRefusal,
  StaffReward,
} from '@tekmadev/abar-shared/schemas';
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import { ArrowLeft, Keyboard, Lock, ScanLine, Timer, UsersRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';

import { PhotoTile } from '@/components/diner/parts';
import { ScreenSignedOut } from '@/components/orders/screen-signed-out';
import { useKitchenSound } from '@/components/orders/use-kitchen-sound';
import { useWaitingOrders } from '@/components/orders/use-waiting-orders';
import { useWakeLock } from '@/components/orders/use-wake-lock';
import { ThemeScope } from '@/components/theme/theme-scope';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { CodeInput } from '@/components/ui/code-input';
import { EmptyState } from '@/components/ui/empty-state';
import { PinPad } from '@/components/ui/pin-pad';
import {
  SegmentedTab,
  SegmentedTabs,
  SegmentedTabsContent,
  SegmentedTabsList,
} from '@/components/ui/segmented-tabs';
import { track } from '@/lib/analytics/client';
import { cn } from '@/lib/cn';
import {
  addBillAction,
  checkRewardAction,
  findGuestAction,
  loadRedeemScreenAction,
  lockRedeemAction,
  redeemRewardAction,
  undoBillAction,
  unlockRedeemAction,
} from '@/lib/redeem/actions';
import { clockTime } from '@/lib/redeem/labels';
import { REWARD_CODE_KIND } from '@/lib/redeem/reward-code-kind';
import { formatMoney } from '@/lib/restaurants/labels';

import { type FoundGuest, GuestBill } from './guest-bill';
import { QrScanner } from './qr-scanner';
import { PointsGiven, RedeemDone, RedeemRefused } from './redeem-result';
import { RewardCheck } from './reward-check';
import { TodayList } from './today-list';

/** After this long without a touch the screen goes back to the orders, locked. */
const IDLE_MS = STAFF_UNLOCK_MINUTES * 60_000;

/** What a code is for: a reward to redeem, or an account to give points to. */
type Mode = 'reward' | 'points';
const CODE_LENGTHS: Record<Mode, number> = {
  reward: REWARD_CODE_LENGTH,
  points: ACCOUNT_CODE_LENGTH,
};

type Step =
  | { kind: 'pin' }
  | { kind: 'code' }
  | { kind: 'scan' }
  /** `at`: the database's time when it was looked up, for the days left. */
  | { kind: 'check'; reward: StaffReward; at: number }
  | { kind: 'refused'; reason: RewardRefusal; reward: StaffReward; at: number }
  | { kind: 'done'; reward: StaffReward }
  /** `requestId` is this bill's own, so trying again after a failure gives its points once. */
  | { kind: 'bill'; code: string; found: FoundGuest; at: number; requestId: string }
  | { kind: 'given'; bill: BillReceipt };

/** Too many wrong PINs or unknown codes: when the next one may be tried. */
interface Wait {
  for: 'pin' | 'code';
  until: string;
}

export interface RedeemScreenViewProps {
  initial: RedeemScreen;
  realtime: { url: string; key: string } | null;
  logo: string | null;
  /** The Orders screen on this host: `/` on orders.abar.food, `/orders` elsewhere. */
  ordersHref: string;
  /** The owner's Staff page, for a restaurant where nobody has a PIN yet. */
  staffHref: string;
}

/** A short buzz where the device can; it is never the only sign. */
function vibrate(pattern: number | number[]): void {
  const { vibrate: buzz } = navigator as { vibrate?: (pattern: number | number[]) => boolean };
  buzz?.call(navigator, pattern);
}

/**
 * Staff redeem (D1 to D3) on the restaurant's Orders screen. A staff member unlocks it with
 * their PIN, types or scans a guest's code, checks the reward and redeems it, or scans a guest's
 * account and gives points for their bill. The database decides every step; this only shows its
 * answers. It locks when someone leaves it, and after five minutes without a touch it goes back
 * to the orders.
 */
export function RedeemScreenView({
  initial,
  realtime,
  logo,
  ordersHref,
  staffHref,
}: RedeemScreenViewProps) {
  const { restaurant } = initial;
  const { timezone, currency } = restaurant;
  const router = useRouter();
  const sound = useKitchenSound();
  const { play } = sound;
  useWakeLock();

  const [staff, setStaff] = useState<RedeemingStaff | null>(initial.staff);
  const [step, setStep] = useState<Step>({ kind: initial.staff === null ? 'pin' : 'code' });
  const [today, setToday] = useState<RedemptionActivity[]>(initial.today);
  const [wait, setWait] = useState<Wait | null>(
    initial.locked_until === null ? null : { for: 'pin', until: initial.locked_until },
  );
  const [pin, setPin] = useState('');
  const centsPerPoint = initial.cents_per_point;
  const [mode, setMode] = useState<Mode>('reward');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);

  // The browser's clock may be wrong; times the database gives are compared with its own.
  const skew = useRef(0);
  useEffect(() => {
    skew.current = Date.parse(initial.server_time) - Date.now();
  }, [initial.server_time]);

  const markSignedOut = useCallback(() => {
    setSignedOut(true);
  }, []);
  const chime = useCallback(() => {
    play('order');
  }, [play]);
  const waitingOrders = useWaitingOrders({
    realtime,
    restaurantId: restaurant.id,
    onNew: chime,
    onSignedOut: markSignedOut,
  });

  const lockScreen = useCallback((message: string | null = null) => {
    setStaff(null);
    setToday([]);
    setPin('');
    setError(null);
    setNotice(message);
    setStep({ kind: 'pin' });
  }, []);

  // Leaving the page locks it. Next.js keeps a page it left in the document, hidden, with its
  // state: when it shows again it starts at the PIN.
  const unlocked = useRef(false);
  const left = useRef(false);
  useEffect(() => {
    unlocked.current = staff !== null;
  }, [staff]);
  useEffect(() => {
    if (left.current) {
      left.current = false;
      setCode('');
      lockScreen();
    }
    return () => {
      left.current = true;
      if (unlocked.current) void lockRedeemAction();
    };
  }, [lockScreen]);

  useEffect(() => {
    let timer = 0;
    const restart = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        router.push(ordersHref);
      }, IDLE_MS);
    };
    restart();
    window.addEventListener('pointerdown', restart, true);
    window.addEventListener('keydown', restart, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', restart, true);
      window.removeEventListener('keydown', restart, true);
    };
  }, [router, ordersHref]);

  // A wait ends by itself.
  useEffect(() => {
    if (wait === null) return;
    const timer = window.setTimeout(
      () => {
        setWait(null);
      },
      Math.max(0, Date.parse(wait.until) - Date.now() - skew.current),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [wait]);

  // Each step starts where it is used: the PIN, the code, or the heading that says what happened.
  // The bill step finds its own place (GuestBill).
  const headingRef = useRef<HTMLHeadingElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    if (step.kind === 'code') {
      codeRef.current?.focus();
    } else if (!firstStep.current && step.kind !== 'bill') {
      headingRef.current?.focus();
    }
    firstStep.current = false;
  }, [step.kind]);

  /** Runs a server action; the network failing is an answer like any other. */
  const ask = async <T,>(action: Promise<T>): Promise<T | { ok: false; error: 'unavailable' }> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      return await action;
    } catch {
      return { ok: false, error: 'unavailable' };
    } finally {
      setBusy(false);
    }
  };

  const readToday = () => {
    void loadRedeemScreenAction().then(
      (result) => {
        if (result.ok && result.screen.staff !== null) setToday(result.screen.today);
      },
      () => undefined,
    );
  };

  const refuse = (message: string) => {
    setError(message);
    play('refused');
    vibrate([60, 80, 60]);
  };

  /** Answers that end any step the same way. Whether this was one of them. */
  const stopped = (
    result: { error: string } | { error: 'rate_limited'; retry_at: string },
  ): boolean => {
    if (result.error === 'signed_out') {
      setSignedOut(true);
    } else if (result.error === 'locked') {
      lockScreen(tStaff('redeem.lockedAgain'));
    } else if (result.error === 'rate_limited' && 'retry_at' in result) {
      setCode('');
      setWait({ for: 'code', until: result.retry_at });
      setStep({ kind: 'code' });
    } else if (result.error === 'unavailable' || result.error === 'invalid') {
      setError(tStaff('redeem.failed'));
    } else {
      return false;
    }
    return true;
  };

  const findGuest = async (value: string, method: 'typed' | 'scanned') => {
    if (centsPerPoint === null) {
      setStep({ kind: 'code' });
      refuse(tStaff('redeem.points.off'));
      return;
    }
    setMode('points');
    setCode(value);
    const result = await ask(findGuestAction(value));
    track('guest_scanned', {
      restaurant: restaurant.slug,
      method,
      result: result.ok ? 'found' : result.error,
    });
    if (result.ok) {
      vibrate(30);
      setStep({
        kind: 'bill',
        code: value,
        found: result,
        at: Date.now() + skew.current,
        requestId: crypto.randomUUID(),
      });
      return;
    }
    if (result.error !== 'locked') setStep({ kind: 'code' });
    if (!stopped(result)) refuse(tStaff('redeem.points.notFound'));
  };

  const giveBill = async (
    from: Extract<Step, { kind: 'bill' }>,
    amountCents: number,
    options: { again: boolean; forTable: boolean },
  ) => {
    const { code: account, requestId } = from;
    const result = await ask(addBillAction({ code: account, amountCents, requestId, ...options }));
    if (result.ok) {
      play('redeemed');
      vibrate(120);
      track('points_given', { restaurant: restaurant.slug });
      readToday();
      setStep({ kind: 'given', bill: result.bill });
      return;
    }
    if (stopped(result)) return;
    if (result.error === 'confirm_again') {
      // Another screen was quicker: staff see its bill first.
      setStep({ ...from, found: { ...from.found, recent_bill: result.recent_bill } });
    } else if (result.error === 'not_found') {
      setStep({ kind: 'code' });
      refuse(tStaff('redeem.points.notFound'));
    } else if (result.error === 'invalid_amount') {
      refuse(
        tStaff('redeem.points.errors.invalid_amount', {
          max: formatMoney(MAX_BILL_CENTS, currency, true),
        }),
      );
    } else {
      refuse(tStaff('redeem.points.errors.no_points'));
    }
  };

  const undoBill = async (bill: BillReceipt) => {
    const result = await ask(undoBillAction(bill.id));
    if (result.ok) {
      track('points_undone', { restaurant: restaurant.slug });
      readToday();
      next();
      setNotice(tStaff('redeem.points.done.undone'));
      return;
    }
    if (stopped(result)) return;
    if (result.error === 'too_late') {
      refuse(tStaff('redeem.points.errors.too_late', { minutes: BILL_UNDO_MINUTES }));
    } else if (result.error === 'spent') {
      refuse(tStaff('redeem.points.errors.spent'));
    } else {
      refuse(tStaff('redeem.points.errors.not_found'));
    }
  };

  const check = async (value: string, method: 'typed' | 'scanned') => {
    setMode('reward');
    setCode(value);
    const result = await ask(checkRewardAction(value));
    track('reward_checked', {
      restaurant: restaurant.slug,
      method,
      result: result.ok ? 'valid' : result.error,
    });
    if (result.ok) {
      vibrate(30);
      setStep({ kind: 'check', reward: result.reward, at: Date.now() + skew.current });
      return;
    }
    switch (result.error) {
      case 'signed_out':
        setSignedOut(true);
        return;
      case 'locked':
        // The code stays: it is checked again after the PIN.
        lockScreen(tStaff('redeem.lockedAgain'));
        return;
      case 'rate_limited':
        setCode('');
        setWait({ for: 'code', until: result.retry_at });
        setStep({ kind: 'code' });
        return;
      case 'not_found':
        setStep({ kind: 'code' });
        refuse(
          `${tStaff('redeem.refused.not_found.title')}. ${tStaff('redeem.refused.not_found.body')}`,
        );
        return;
      case 'unavailable':
      case 'invalid':
        setStep({ kind: 'code' });
        setError(tStaff('redeem.failed'));
        return;
      default:
        play('refused');
        vibrate([60, 80, 60]);
        readToday();
        setStep({
          kind: 'refused',
          reason: result.error,
          reward: result.reward,
          at: Date.now() + skew.current,
        });
    }
  };

  const unlock = async (value: string) => {
    const result = await ask(unlockRedeemAction(value));
    setPin('');
    if (result.ok) {
      setStaff(result.staff);
      setToday(result.today);
      track('redeem_unlocked', { restaurant: restaurant.slug });
      // A code typed before the screen locked itself goes on where it was.
      if (code.length !== CODE_LENGTHS[mode]) setStep({ kind: 'code' });
      else if (mode === 'points') await findGuest(code, 'typed');
      else await check(code, 'typed');
      return;
    }
    switch (result.error) {
      case 'invalid_pin':
        refuse(tStaffPlural('redeem.pin.wrong', result.tries_left));
        return;
      case 'rate_limited':
        setWait({ for: 'pin', until: result.retry_at });
        return;
      case 'signed_out':
        setSignedOut(true);
        return;
      case 'no_staff':
        router.refresh();
        return;
      case 'unavailable':
      case 'invalid':
        setError(tStaff('redeem.failed'));
    }
  };

  const redeem = async (reward: StaffReward) => {
    const result = await ask(
      redeemRewardAction({
        code: reward.code,
        // The step shows "Check that the bill is $30 or more" above the button.
        minSpendConfirmed: reward.rules.minSpendCents !== null,
      }),
    );
    if (result.ok) {
      play('redeemed');
      vibrate(120);
      track('reward_redeemed', { restaurant: restaurant.slug });
      readToday();
      setStep({ kind: 'done', reward: result.reward });
      return;
    }
    switch (result.error) {
      case 'signed_out':
        setSignedOut(true);
        return;
      case 'locked':
        lockScreen(tStaff('redeem.lockedAgain'));
        return;
      case 'rate_limited':
        setWait({ for: 'code', until: result.retry_at });
        setStep({ kind: 'code' });
        return;
      case 'confirm_min_spend':
        setStep({ kind: 'check', reward: result.reward, at: Date.now() + skew.current });
        return;
      case 'not_found':
        setStep({ kind: 'code' });
        refuse(tStaff('redeem.refused.not_found.title'));
        return;
      case 'unavailable':
      case 'invalid':
        setError(tStaff('redeem.failed'));
        return;
      default:
        play('refused');
        vibrate([60, 80, 60]);
        readToday();
        setStep({
          kind: 'refused',
          reason: result.error,
          reward: result.reward,
          at: Date.now() + skew.current,
        });
    }
  };

  const look = mode === 'points' ? findGuest : check;

  function next() {
    setCode('');
    setError(null);
    setStep({ kind: 'code' });
  }

  const lockNow = () => {
    setCode('');
    lockScreen();
    void lockRedeemAction();
  };

  if (signedOut) return <ScreenSignedOut />;

  const colors = restaurant.theme?.colors ?? defaultTheme;
  if (step.kind === 'done') {
    return (
      <ThemeScope theme={colors} className="flex min-h-dvh flex-col bg-bg">
        <RedeemDone
          reward={step.reward}
          by={step.reward.redeemed_by ?? staff?.name ?? ''}
          timeZone={timezone}
          headingRef={headingRef}
          onNext={next}
        />
      </ThemeScope>
    );
  }

  if (step.kind === 'given') {
    return (
      <ThemeScope theme={colors} className="flex min-h-dvh flex-col bg-bg">
        <PointsGiven
          bill={step.bill}
          busy={busy}
          error={error}
          headingRef={headingRef}
          onNext={next}
          onUndo={() => void undoBill(step.bill)}
        />
      </ThemeScope>
    );
  }

  return (
    <ThemeScope theme={colors} className="flex min-h-dvh flex-col bg-bg">
      <RedeemHeader
        name={restaurant.name}
        logo={logo}
        staff={staff}
        waitingOrders={waitingOrders}
        ordersHref={ordersHref}
        onLock={lockNow}
      />
      {step.kind === 'pin' ? (
        <main
          id="main"
          className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-5 px-screen py-6 sm:justify-center"
        >
          {!initial.staff_ready ? (
            <EmptyState
              icon={<UsersRound />}
              headingLevel="h1"
              title={tStaff('redeem.noStaff.title')}
              body={tStaff('redeem.noStaff.body')}
              action={
                <Button asChild>
                  <a href={staffHref}>{tStaff('redeem.noStaff.action')}</a>
                </Button>
              }
            />
          ) : wait?.for === 'pin' ? (
            <WaitNotice wait={wait} timeZone={timezone} />
          ) : (
            <>
              <StepTitle
                headingRef={headingRef}
                title={tStaff('redeem.pin.title')}
                body={notice ?? tStaff('redeem.pin.body')}
                className="text-center"
              />
              <PinPad
                value={pin}
                onValueChange={(value) => {
                  setPin(value);
                  setError(null);
                }}
                onSubmit={(value) => void unlock(value)}
                minLength={STAFF_PIN_MIN_LENGTH}
                maxLength={STAFF_PIN_MAX_LENGTH}
                submitLabel={tStaff('redeem.pin.unlock')}
                error={error ?? undefined}
                busy={busy}
              />
            </>
          )}
        </main>
      ) : step.kind === 'code' || step.kind === 'scan' ? (
        <main
          id="main"
          className="mx-auto grid w-full max-w-5xl flex-1 content-start gap-10 px-screen py-6 md:grid-cols-2 md:gap-12 md:py-10"
        >
          <div className="flex flex-col gap-5">
            {wait?.for === 'code' ? (
              <WaitNotice wait={wait} timeZone={timezone} />
            ) : step.kind === 'scan' ? (
              <>
                <StepTitle
                  headingRef={headingRef}
                  title={tStaff('redeem.scan.title')}
                  body={tStaff('redeem.scan.body')}
                />
                <QrScanner
                  busy={busy}
                  onCode={(scanned) =>
                    void (scanned.kind === 'points' ? findGuest : check)(scanned.code, 'scanned')
                  }
                />
                <Button
                  variant="secondary"
                  size="lg"
                  fullWidth
                  leadingIcon={<Keyboard />}
                  onClick={() => {
                    setStep({ kind: 'code' });
                  }}
                >
                  {tStaff('redeem.scan.type')}
                </Button>
              </>
            ) : (
              <>
                {notice === null ? null : <Banner tone="success" title={notice} />}
                <CodeEntry
                  mode={mode}
                  // A restaurant that gives no points only redeems rewards here.
                  givesPoints={centsPerPoint !== null}
                  onModeChange={(chosen) => {
                    setMode(chosen);
                    setCode('');
                    setError(null);
                    setNotice(null);
                  }}
                  code={code}
                  onCodeChange={(value) => {
                    setCode(value);
                    setError(null);
                  }}
                  onCode={(value) => void look(value, 'typed')}
                  onWrongCharacter={() => {
                    setError(tStaff('redeem.code.badCharacter'));
                  }}
                  onScan={() => {
                    setError(null);
                    setNotice(null);
                    setStep({ kind: 'scan' });
                  }}
                  busy={busy}
                  error={error}
                  headingRef={headingRef}
                  codeRef={codeRef}
                />
              </>
            )}
          </div>
          <TodayList items={today} timeZone={timezone} />
        </main>
      ) : (
        <main
          id="main"
          className="mx-auto flex w-full max-w-lg flex-1 flex-col px-screen py-6 sm:py-10"
        >
          {step.kind === 'check' ? (
            <RewardCheck
              reward={step.reward}
              currency={currency}
              timeZone={timezone}
              now={new Date(step.at)}
              busy={busy}
              error={error}
              headingRef={headingRef}
              onRedeem={() => void redeem(step.reward)}
              onCancel={next}
            />
          ) : step.kind === 'bill' ? (
            <GuestBill
              found={step.found}
              currency={currency}
              centsPerPoint={centsPerPoint ?? 0}
              timeZone={timezone}
              now={new Date(step.at)}
              busy={busy}
              error={error}
              onGive={(amountCents, options) => void giveBill(step, amountCents, options)}
              onCancel={next}
            />
          ) : (
            <RedeemRefused
              reason={step.reason}
              reward={step.reward}
              timeZone={timezone}
              now={new Date(step.at)}
              headingRef={headingRef}
              onNext={next}
            />
          )}
        </main>
      )}
    </ThemeScope>
  );
}

/**
 * D1: a guest's code, typed or scanned. Where the restaurant gives points, staff choose first
 * whether they redeem a reward or give points; the camera reads both kinds either way.
 */
function CodeEntry({
  mode,
  givesPoints,
  onModeChange,
  code,
  onCodeChange,
  onCode,
  onWrongCharacter,
  onScan,
  busy,
  error,
  headingRef,
  codeRef,
}: {
  mode: Mode;
  givesPoints: boolean;
  onModeChange: (mode: Mode) => void;
  code: string;
  onCodeChange: (code: string) => void;
  /** A whole code was typed, or "Check code" pressed. */
  onCode: (code: string) => void;
  onWrongCharacter: () => void;
  onScan: () => void;
  busy: boolean;
  error: string | null;
  headingRef: RefObject<HTMLHeadingElement | null>;
  codeRef: RefObject<HTMLInputElement | null>;
}) {
  const length = CODE_LENGTHS[mode];
  const points = mode === 'points';
  const form = (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && code.length === length) onCode(code);
      }}
    >
      <StepTitle
        headingRef={headingRef}
        title={tStaff(points ? 'redeem.points.title' : 'redeem.code.title')}
        body={tStaff(points ? 'redeem.points.body' : 'redeem.code.body')}
      />
      <CodeInput
        ref={codeRef}
        kind={REWARD_CODE_KIND}
        size="lg"
        groupEvery={points ? 4 : undefined}
        length={length}
        label={tStaff(points ? 'redeem.points.label' : 'redeem.code.label')}
        hint={null}
        value={code}
        error={error ?? undefined}
        onValueChange={onCodeChange}
        onRejected={onWrongCharacter}
        onComplete={(value) => {
          if (!busy) onCode(value);
        }}
      />
      <div className="flex flex-col gap-3">
        <Button
          type="submit"
          variant="ink"
          size="lg"
          fullWidth
          loading={busy}
          disabled={busy || code.length < length}
        >
          {tStaff(points ? 'redeem.points.check' : 'redeem.code.check')}
        </Button>
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          disabled={busy}
          leadingIcon={<ScanLine />}
          onClick={onScan}
        >
          {tStaff('redeem.code.scan')}
        </Button>
      </div>
    </form>
  );
  if (!givesPoints) return form;
  return (
    <SegmentedTabs
      value={mode}
      onValueChange={(value) => {
        onModeChange(value === 'points' ? 'points' : 'reward');
      }}
      className="flex flex-col gap-6"
    >
      <SegmentedTabsList label={tStaff('redeem.modes.label')} className="flex w-full">
        <SegmentedTab value="reward" className="flex-1">
          {tStaff('redeem.modes.reward')}
        </SegmentedTab>
        <SegmentedTab value="points" className="flex-1">
          {tStaff('redeem.modes.points')}
        </SegmentedTab>
      </SegmentedTabsList>
      <SegmentedTabsContent value={mode} tabIndex={-1} className="focus-visible:outline-none">
        {form}
      </SegmentedTabsContent>
    </SegmentedTabs>
  );
}

function StepTitle({
  headingRef,
  title,
  body,
  className,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  title: string;
  body: string;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="font-heading text-h1 text-balance text-ink focus-visible:outline-none"
      >
        {title}
      </h1>
      <p className="text-body text-pretty text-muted">{body}</p>
    </div>
  );
}

function WaitNotice({ wait, timeZone }: { wait: Wait; timeZone: string }) {
  return (
    <EmptyState
      icon={<Timer />}
      headingLevel="h1"
      title={tStaff(wait.for === 'pin' ? 'redeem.wait.pinTitle' : 'redeem.wait.codeTitle')}
      body={tStaff('redeem.wait.body', { time: clockTime(wait.until, timeZone) })}
    />
  );
}

/** The restaurant, who is redeeming, the way back to the orders and "Lock". */
function RedeemHeader({
  name,
  logo,
  staff,
  waitingOrders,
  ordersHref,
  onLock,
}: {
  name: string;
  logo: string | null;
  staff: RedeemingStaff | null;
  waitingOrders: number;
  ordersHref: string;
  onLock: () => void;
}) {
  const control =
    'inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center gap-2 rounded-pill px-3 sm:px-4 text-small font-semibold transition-colors duration-(--abar-duration-fast) ease-move focus-visible:focus-ring [&_svg]:size-5';
  return (
    <header className="bg-header-bg text-on-header">
      {/* One row on a phone too, so the code and its buttons stay in reach. */}
      <div className="flex items-center gap-3 px-screen py-3 sm:gap-4">
        <div className="flex min-w-0 grow items-center gap-3">
          {logo === null ? (
            <span
              aria-hidden="true"
              className="hidden size-11 shrink-0 items-center justify-center rounded-logo bg-surface font-heading text-h3 text-ink sm:flex"
            >
              {name.charAt(0)}
            </span>
          ) : (
            <PhotoTile
              src={logo}
              className="hidden size-11 shrink-0 rounded-logo bg-surface sm:flex"
            />
          )}
          <div className="flex min-w-0 flex-col">
            <p className="truncate font-heading text-h3">
              <span className="sm:hidden">{name}</span>
              <span className="max-sm:hidden">{tStaff('redeem.title', { restaurant: name })}</span>
            </p>
            <p className="truncate text-caption">
              {staff === null
                ? tStaff('redeem.locked')
                : tStaff('redeem.signedInAs', { name: staff.name })}
            </p>
          </div>
        </div>
        <nav className="flex items-center gap-2" aria-label={tStaff('redeem.backToOrders')}>
          <Link
            href={ordersHref}
            prefetch={false}
            className={cn(
              control,
              waitingOrders > 0
                ? 'bg-on-header text-header-bg hover:shadow-float'
                : 'ring-on-header-soft hover:bg-on-header/10',
            )}
          >
            <ArrowLeft aria-hidden="true" />
            {waitingOrders > 0
              ? tStaffPlural('redeem.newOrders', waitingOrders)
              : tStaff('redeem.backToOrders')}
          </Link>
          {staff === null ? null : (
            <button
              type="button"
              onClick={onLock}
              className={cn(control, 'ring-on-header-soft hover:bg-on-header/10')}
            >
              <Lock aria-hidden="true" />
              <span className="max-sm:sr-only">{tStaff('redeem.lock')}</span>
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}

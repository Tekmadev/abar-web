'use client';

// Dev-only gallery section (see gallery.tsx): what staff see when they redeem a reward, with a
// fictional one. Nothing is sent. "Redeemed" fills a whole screen, so it is not shown here.

import {
  REWARD_CODE_LENGTH,
  STAFF_PIN_MAX_LENGTH,
  STAFF_PIN_MIN_LENGTH,
} from '@tekmadev/abar-shared/constants';
import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { type ReactNode, useState } from 'react';

import { GuestBill } from '@/components/redeem/guest-bill';
import { RedeemRefused } from '@/components/redeem/redeem-result';
import { RewardCheck } from '@/components/redeem/reward-check';
import { TodayList } from '@/components/redeem/today-list';
import { CodeInput } from '@/components/ui/code-input';
import { PinPad } from '@/components/ui/pin-pad';
import { REWARD_CODE_KIND } from '@/lib/redeem/reward-code-kind';

import {
  EXAMPLE_GUEST,
  EXAMPLE_POINTS_REWARD,
  EXAMPLE_REDEMPTIONS,
  EXAMPLE_REWARD,
  EXAMPLE_REWARD_NOW,
  EXAMPLE_REWARD_TIME_ZONE,
} from '../example-rewards';

const nothing = () => undefined;

function ExamplePinPad({
  start,
  label,
  ...state
}: {
  start: string;
  label: string;
  error?: string;
  busy?: boolean;
  disabled?: boolean;
}) {
  const [pin, setPin] = useState(start);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-small text-muted">{label}</p>
      <PinPad
        {...state}
        value={pin}
        onValueChange={setPin}
        onSubmit={nothing}
        minLength={STAFF_PIN_MIN_LENGTH}
        maxLength={STAFF_PIN_MAX_LENGTH}
        submitLabel={tStaff('redeem.pin.unlock')}
      />
    </div>
  );
}

export function RedeemSection({
  Section,
}: {
  Section: (props: { id: string; title: string; children: ReactNode }) => ReactNode;
}) {
  return (
    <Section id="redeem" title="Redeeming rewards and giving points">
      <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
        <ExamplePinPad start="" label="PIN pad, empty" />
        <ExamplePinPad start="48" label="Wrong PIN" error={tStaffPlural('redeem.pin.wrong', 3)} />
        <ExamplePinPad start="4826" label="Checking the PIN" busy />
        <ExamplePinPad start="" label="Too many wrong PINs" disabled />
      </div>
      <p className="text-small text-muted">A reward code: empty, half typed and refused</p>
      {['', 'K7M', 'K7M2QX'].map((code) => (
        <CodeInput
          key={code}
          kind={REWARD_CODE_KIND}
          size="lg"
          length={REWARD_CODE_LENGTH}
          label={tStaff('redeem.code.label')}
          hint={null}
          defaultValue={code}
          error={
            code.length === REWARD_CODE_LENGTH
              ? tStaff('redeem.refused.not_found.title')
              : undefined
          }
        />
      ))}
      <p className="text-small text-muted">
        A reward to check, one that cannot be used, and one a guest paid for with points
      </p>
      <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
        <RewardCheck
          reward={EXAMPLE_REWARD}
          currency="CAD"
          timeZone={EXAMPLE_REWARD_TIME_ZONE}
          now={EXAMPLE_REWARD_NOW}
          busy={false}
          error={null}
          onRedeem={nothing}
          onCancel={nothing}
        />
        <RedeemRefused
          reason="already_redeemed"
          reward={{
            ...EXAMPLE_REWARD,
            redeemed_at: '2026-12-19T00:12:00Z',
            redeemed_by: 'Ana',
          }}
          timeZone={EXAMPLE_REWARD_TIME_ZONE}
          now={EXAMPLE_REWARD_NOW}
          onNext={nothing}
        />
        <RewardCheck
          reward={EXAMPLE_POINTS_REWARD}
          currency="CAD"
          timeZone={EXAMPLE_REWARD_TIME_ZONE}
          now={EXAMPLE_REWARD_NOW}
          busy={false}
          error={null}
          onRedeem={nothing}
          onCancel={nothing}
        />
      </div>
      <p className="text-small text-muted">
        A guest&apos;s bill, one typed earlier on the same visit, and one who ordered in a group
      </p>
      <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
        {[
          EXAMPLE_GUEST,
          {
            ...EXAMPLE_GUEST,
            recent_bill: {
              at: '2026-12-19T00:05:00Z',
              amount_cents: 6400,
              points: 640,
              staff_name: 'Ana',
            },
          },
          { ...EXAMPLE_GUEST, table_order_cents: 11800 },
        ].map((found, index) => (
          <GuestBill
            key={index}
            found={found}
            currency="CAD"
            centsPerPoint={10}
            timeZone={EXAMPLE_REWARD_TIME_ZONE}
            now={EXAMPLE_REWARD_NOW}
            busy={false}
            error={null}
            onGive={nothing}
            onCancel={nothing}
            takesFocus={false}
          />
        ))}
      </div>
      <TodayList items={EXAMPLE_REDEMPTIONS} timeZone={EXAMPLE_REWARD_TIME_ZONE} />
    </Section>
  );
}

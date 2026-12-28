'use client';

import { MAX_REWARD_EXPIRY_DAYS } from '@tekmadev/abar-shared/constants';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import {
  MAX_GIFT_LENGTH,
  MAX_GIFT_MIN_SPEND_CENTS,
  WINBACK_DAYS,
} from '@tekmadev/abar-shared/opening';
import { type SubmitEvent, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Modal } from '@/components/ui/modal';
import { MoneyInput } from '@/components/ui/money-input';
import { TextInput } from '@/components/ui/text-input';
import { saveBirthdayGiftAction, saveWinbackGiftAction } from '@/lib/dashboard/automations-actions';
import {
  automationsAnswer,
  checkGivenGift,
  type GivenGift,
  givenGift,
  type GivenGiftDetails,
  type GivenGiftField,
  typedGivenGift,
} from '@/lib/dashboard/automations-flow';
import { formatMoney } from '@/lib/restaurants/labels';

/** Sets a gift the database gives by itself, or changes it: for birthdays, or to win guests back. */
export function GivenGiftFormModal({
  kind,
  open,
  restaurant,
  gift,
  currency,
  onClose,
  onDone,
}: {
  kind: GivenGift;
  open: boolean;
  restaurant: { readonly id: string; readonly name: string };
  /** The gift there is, or was before it was stopped. */
  gift: GivenGiftDetails | null;
  currency: string;
  onClose: () => void;
  onDone: (gift: GivenGiftDetails) => void;
}) {
  const [typed, setTyped] = useState(() => typedGivenGift(gift));
  const [problems, setProblems] = useState<readonly GivenGiftField[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const whatRef = useRef<HTMLInputElement>(null);
  const sinceRef = useRef<HTMLInputElement>(null);
  const minSpendRef = useRef<HTMLInputElement>(null);
  const expiryRef = useRef<HTMLInputElement>(null);
  const places = { what: whatRef, since: sinceRef, minSpend: minSpendRef, expiry: expiryRef };

  /** A field someone is fixing stops saying it is wrong. */
  const change = (field: GivenGiftField, value: string) => {
    setTyped((last) => ({ ...last, [field]: value }));
    setProblems((last) => last.filter((each) => each !== field));
  };
  const message: Record<GivenGiftField, string> = {
    what: tStaff('setup.errors.gift', { max: MAX_GIFT_LENGTH }),
    since: tStaff('rewardsPage.winback.sinceError', WINBACK_DAYS),
    minSpend: tStaff('setup.errors.minSpend', {
      amount: formatMoney(MAX_GIFT_MIN_SPEND_CENTS, currency, true),
    }),
    expiry: tStaff('setup.errors.expiry', { max: MAX_REWARD_EXPIRY_DAYS }),
  };
  const errorFor = (field: GivenGiftField) =>
    problems.includes(field) ? message[field] : undefined;

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const { gift: input, problems: wrong } = checkGivenGift(kind, typed);
    setFailed(false);
    setProblems(wrong);
    const [first] = wrong;
    if (first !== undefined) {
      places[first].current?.focus();
      return;
    }
    setBusy(true);
    const save = kind === 'birthday' ? saveBirthdayGiftAction : saveWinbackGiftAction;
    const result = await automationsAnswer(save(restaurant.id, input));
    setBusy(false);
    const saved = result.ok ? (givenGift(result.automations, kind) ?? null) : null;
    if (saved === null) setFailed(true);
    else onDone(saved);
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={tStaff(`rewardsPage.${kind}.title`)}
      description={
        kind === 'birthday'
          ? tStaff('rewardsPage.birthday.form')
          : tStaff('rewardsPage.winback.form', { restaurant: restaurant.name })
      }
      initialFocus={whatRef}
      onSubmit={(event) => void submit(event)}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {tStaff('rewardsPage.form.cancel')}
          </Button>
          <Button type="submit" loading={busy} disabled={busy}>
            {tStaff('rewardsPage.form.save')}
          </Button>
        </>
      }
    >
      {failed ? <Banner tone="danger" title={tStaff('rewardsPage.errors.failed')} /> : null}
      <TextInput
        ref={whatRef}
        label={tStaff('rewardsPage.form.name')}
        hint={tStaff(`rewardsPage.${kind}.nameHint`)}
        value={typed.what}
        maxLength={MAX_GIFT_LENGTH}
        autoComplete="off"
        error={errorFor('what')}
        onChange={(event) => {
          change('what', event.target.value);
        }}
      />
      {kind === 'winback' ? (
        <TextInput
          ref={sinceRef}
          label={tStaff('rewardsPage.winback.since')}
          hint={tStaff('rewardsPage.winback.sinceHint')}
          value={typed.since}
          inputMode="numeric"
          maxLength={3}
          autoComplete="off"
          inputClassName="tabular-nums"
          error={errorFor('since')}
          onChange={(event) => {
            change('since', event.target.value.replace(/\D/g, ''));
          }}
        />
      ) : null}
      <div className="grid grid-cols-2 items-start gap-4">
        <MoneyInput
          ref={minSpendRef}
          label={tStaff('rewardsPage.form.minSpend')}
          hint={tStaff('rewardsPage.form.minSpendHint')}
          currency={currency}
          value={typed.minSpend}
          error={errorFor('minSpend')}
          onValueChange={(value) => {
            change('minSpend', value);
          }}
        />
        <TextInput
          ref={expiryRef}
          label={tStaff('rewardsPage.form.expiry')}
          hint={tStaff(`rewardsPage.${kind}.expiryHint`)}
          value={typed.expiry}
          inputMode="numeric"
          maxLength={3}
          autoComplete="off"
          inputClassName="tabular-nums"
          error={errorFor('expiry')}
          onChange={(event) => {
            change('expiry', event.target.value.replace(/\D/g, ''));
          }}
        />
      </div>
      <Checkbox
        label={tStaff('rewardsPage.form.dineIn')}
        checked={typed.dineIn}
        onCheckedChange={(next) => {
          setTyped((last) => ({ ...last, dineIn: next === true }));
        }}
      />
    </Modal>
  );
}

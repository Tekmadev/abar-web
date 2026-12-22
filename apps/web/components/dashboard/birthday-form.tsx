'use client';

import { MAX_REWARD_EXPIRY_DAYS } from '@tekmadev/abar-shared/constants';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { MAX_GIFT_LENGTH, MAX_GIFT_MIN_SPEND_CENTS } from '@tekmadev/abar-shared/opening';
import type { WelcomeGift } from '@tekmadev/abar-shared/schemas';
import { type SubmitEvent, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Modal } from '@/components/ui/modal';
import { MoneyInput } from '@/components/ui/money-input';
import { TextInput } from '@/components/ui/text-input';
import { saveBirthdayGiftAction } from '@/lib/dashboard/automations-actions';
import { automationsAnswer } from '@/lib/dashboard/automations-flow';
import { checkGift, type GiftField, typedGift } from '@/lib/dashboard/opening-flow';
import { formatMoney } from '@/lib/restaurants/labels';

/** Sets the gift guests get for their birthday, or changes it. */
export function BirthdayFormModal({
  open,
  restaurantId,
  gift,
  currency,
  onClose,
  onDone,
}: {
  open: boolean;
  restaurantId: string;
  /** The gift there is, or was before it was stopped. */
  gift: WelcomeGift | null;
  currency: string;
  onClose: () => void;
  onDone: (gift: WelcomeGift) => void;
}) {
  const [typed, setTyped] = useState(() => typedGift(gift));
  const [problems, setProblems] = useState<readonly GiftField[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const whatRef = useRef<HTMLInputElement>(null);
  const minSpendRef = useRef<HTMLInputElement>(null);
  const expiryRef = useRef<HTMLInputElement>(null);
  const places = { what: whatRef, minSpend: minSpendRef, expiry: expiryRef };

  /** A field someone is fixing stops saying it is wrong. */
  const change = (field: GiftField, value: string) => {
    setTyped((last) => ({ ...last, [field]: value }));
    setProblems((last) => last.filter((each) => each !== field));
  };
  const message: Record<GiftField, string> = {
    what: tStaff('setup.errors.gift', { max: MAX_GIFT_LENGTH }),
    minSpend: tStaff('setup.errors.minSpend', {
      amount: formatMoney(MAX_GIFT_MIN_SPEND_CENTS, currency, true),
    }),
    expiry: tStaff('setup.errors.expiry', { max: MAX_REWARD_EXPIRY_DAYS }),
  };
  const errorFor = (field: GiftField) => (problems.includes(field) ? message[field] : undefined);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const { gift: input, problems: wrong } = checkGift(typed);
    setFailed(false);
    setProblems(wrong);
    const [first] = wrong;
    if (first !== undefined) {
      places[first].current?.focus();
      return;
    }
    setBusy(true);
    const result = await automationsAnswer(saveBirthdayGiftAction(restaurantId, input));
    setBusy(false);
    if (result.ok && result.automations.birthday_gift !== null) {
      onDone(result.automations.birthday_gift);
    } else {
      setFailed(true);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={tStaff('rewardsPage.birthday.title')}
      description={tStaff('rewardsPage.birthday.form')}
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
        hint={tStaff('rewardsPage.birthday.nameHint')}
        value={typed.what}
        maxLength={MAX_GIFT_LENGTH}
        autoComplete="off"
        error={errorFor('what')}
        onChange={(event) => {
          change('what', event.target.value);
        }}
      />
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
          hint={tStaff('rewardsPage.birthday.expiryHint')}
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
